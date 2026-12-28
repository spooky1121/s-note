#!/usr/bin/env python3
"""Build a checked catalog seed and audit reports from the original WebP archive."""
import argparse
import base64
import csv
import hashlib
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
RULES = ROOT / "research/vehicle-taxonomy/model-images/matches.csv"
MANIFEST = "b74c0ee0931ea2ebecb7191fdaffb24e908762dee6316d4cd7402880caf59314"
DB = "snote_catalog_private"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def require(ok, message):
    if not ok:
        raise ValueError(message)


def selected(rule, row):
    if rule["status"] != "matched":
        return False
    # Conversion bodywork may be recorded on either level, including the high-roof Palisade.
    for field in ("badge_value", "badge_detail_value"):
        if re.search("하이루프|리무진|휠체어|캠핑|어린이|특장|앰뷸런스", row[field] or ""):
            return False
    detail, pattern = rule["badge_detail"], rule["badge_rule"]
    if detail and row["badge_detail_value"] != detail:
        return False
    if not pattern:
        return True
    require(pattern[0] in ("+", "!") and len(pattern) > 1, pattern)
    hit = re.search(pattern[1:], row["badge_value"] or "", re.I)
    return bool(hit) == (pattern[0] == "+")


def compile_archive(archive, out):
    raw = (ROOT / "assets/vehicle-catalog.json").read_bytes()
    require(sha(raw) == MANIFEST, "Catalog changed. Review this dataset before importing.")
    catalog = json.loads(raw)
    version, rows = catalog["catalogVersion"], catalog["records"]
    by_model = defaultdict(list)
    for i, row in enumerate(rows, 1):
        require(row["id"] == row["researchId"], "Unexpected catalog identity")
        by_model[row["manufacturer_value"], row["model_code"]].append((i, row))

    with RULES.open(encoding="utf-8", newline="") as f:
        rules = list(csv.DictReader(f))
    images, review, files, bindings = [], [], [], {}
    require(len(rules) == len({r["sha256"] for r in rules}) == 322, "Image inventory changed")
    with ZipFile(archive) as z:
        names = [r["filename"] for r in rules]
        require(sorted(z.namelist()) == sorted(names) and len(set(names)) == len(names), "Unexpected ZIP members")
        for rule in rules:
            name, digest, maker = rule["filename"], rule["sha256"], rule["manufacturer"]
            require(z.getinfo(name).file_size <= 1048576, name)
            blob = z.read(name)
            require(sha(blob) == digest and blob[:4] == b"RIFF" and blob[8:16] == b"WEBPVP8X"
                    and blob[24:30].hex() == "8f0100f90000", "Expected reviewed 400x250 WebP: " + name)
            files.append((digest, base64.b64encode(blob).decode("ascii")))
            status = rule["status"]
            codes = rule["model_codes"].split(",") if rule["model_codes"] else []
            require(status in ("matched", "conditional", "hold") and (status == "hold") == (not codes), name)
            require(status == "matched" or rule["note"], "Missing reason: " + name)
            ordinals, model_names = [], []
            for code in codes:
                candidates = by_model[maker, code]
                require(candidates and len({r["model_group_code"] for _, r in candidates}) == 1, name)
                model_names.append(candidates[0][1]["model_value"])
                hits = [(i, r) for i, r in candidates if selected(rule, r)]
                require(bool(hits) == (status == "matched"), "Unexpected membership: " + name)
                for i, r in hits:
                    require(i not in bindings, "Duplicate catalog match: " + name)
                    bindings[i] = digest
                    ordinals.append(i)
            images.append(dict(h=digest, f=name, m=maker, c=codes, g=rule["generation"],
                               s=status, n=rule["note"], ids=ordinals))
            review.append(dict(key=name.replace("참고_0236", "ref0236").split("_")[0],
                               filename=name, brand=maker, models=model_names, generation=rule["generation"],
                               status=status, count=len(ordinals), note=rule["note"]))
    out.mkdir(parents=True, exist_ok=True)

    def save(name, body):
        (out / name).write_text(body, encoding="utf-8")

    save("review.json", json.dumps(review, ensure_ascii=False, indent=2))
    labels = {"matched": "연결", "conditional": "조건 확인", "hold": "보류"}
    with (out / "review.csv").open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["파일명", "제조사", "DB 차종", "세대·차체", "상태", "연결 등급 수", "비고", "SHA-256"])
        for item, im in zip(review, images):
            writer.writerow([im["f"], im["m"], " / ".join(item["models"]), im["g"],
                             labels[im["s"]], item["count"], im["n"], im["h"]])
    index = {x["h"]: x for x in images}
    with (out / "bindings.csv").open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["파일명", "제조사", "차종", "세대·차체", "등급군", "등급", "세부 등급", "dataset_version", "research_id"])
        for i, digest in sorted(bindings.items(), key=lambda kv: (index[kv[1]]["f"], kv[0])):
            row, im = rows[i - 1], index[digest]
            writer.writerow([im["f"], im["m"], row["model_value"], im["g"], row["badge_group_value"],
                             row["badge_value"], row["badge_detail_value"], version, row["id"]])
    ids_hash = sha("\n".join(r["id"] for r in rows).encode())
    link_hash = sha("\n".join(rows[i - 1]["id"] + ":" + bindings[i] for i in sorted(bindings)).encode())
    file_hash = sha("\n".join(sorted(index)).encode())
    save("00-matches.sql", seed_sql(images, version, len(rows), ids_hash, len(bindings), link_hash))
    for start in range(0, len(files), 40):
        batch = files[start:start + 40]
        values = ",\n".join(f"('{h}',decode('{content}','base64'))" for h, content in batch)
        save(f"{start // 40 + 1:02d}-webp.sql",
             f"insert into {DB}.model_image_webp (image_sha256,webp) values\n{values}\n"
             "on conflict (image_sha256) do nothing returning image_sha256;\n")
    stats = dict(Counter(im["s"] for im in images), bindings=len(bindings), links_sha256=link_hash,
                 images_sha256=file_hash, bytes=sum(len(base64.b64decode(b)) for _, b in files))
    save("expected.json", json.dumps(stats, indent=2))
    print(json.dumps(stats))


def seed_sql(images, version, total, ids_hash, link_count, link_hash):
    # Ordinals are used for transport only. Verify the complete ID order first.
    data = json.dumps(images, ensure_ascii=False, separators=(",", ":"))
    require("$seed$" not in data and "$batch$" not in data, "Invalid delimiter")
    return f"""do $seed$
declare
  batch jsonb := $batch$ {data} $batch$::jsonb;
  v text := '{version}';
  digest text;
  num integer;
begin
  if not exists (
    select 1 from {DB}.active_dataset a join {DB}.datasets d using (dataset_version)
    where a.singleton and a.activated_at is not null and d.activated_at is not null
      and d.dataset_version = v and d.manifest_sha256 = '{MANIFEST}' and d.expected_count = {total}
  ) then raise exception 'Active vehicle catalog mismatch'; end if;
  select count(*), encode(sha256(convert_to(string_agg(research_id, chr(10) order by ordinal),'UTF8')),'hex')
    into num, digest from {DB}.catalog_entries where dataset_version = v;
  if num <> {total} or digest is distinct from '{ids_hash}' then
    raise exception 'Catalog entry order mismatch';
  end if;

  insert into {DB}.model_images (image_sha256,source_name,manufacturer,model_codes,generation,status,note)
    select h,f,m,c,g,s,n from jsonb_to_recordset(batch)
      as x(h text, f text, m text, c text[], g text, s text, n text)
    on conflict (image_sha256) do nothing;
  if exists (
    select 1 from jsonb_to_recordset(batch) as x(h text,f text,m text,c text[],g text,s text,n text)
    left join {DB}.model_images i on i.image_sha256=x.h
    where (i.source_name,i.manufacturer,i.model_codes,i.generation,i.status,i.note)
      is distinct from (x.f,x.m,x.c,x.g,x.s,x.n)
  ) then raise exception 'Conflicting image metadata'; end if;

  insert into {DB}.model_image_entries (dataset_version,research_id,image_sha256)
    select v, e.research_id, x.h
    from jsonb_to_recordset(batch) as x(h text, m text, c text[], s text, ids int[])
    cross join lateral unnest(x.ids) as target(pos)
    join {DB}.catalog_entries e on e.dataset_version=v and e.ordinal=target.pos
    where x.s='matched' and e.payload->>'manufacturer_value'=x.m and e.payload->>'model_code'=any(x.c)
    on conflict (dataset_version,research_id) do nothing;
  select count(*), encode(sha256(convert_to(string_agg(e.research_id || ':' || b.image_sha256,
      chr(10) order by e.ordinal),'UTF8')),'hex') into num,digest
    from {DB}.model_image_entries b join {DB}.catalog_entries e using(dataset_version,research_id)
    where b.dataset_version=v and b.image_sha256 in (select value->>'h' from jsonb_array_elements(batch));
  if num <> {link_count} or digest is distinct from '{link_hash}' then
    raise exception 'Image binding mismatch';
  end if;
end;
$seed$;
"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    compile_archive(args.archive, args.output)
