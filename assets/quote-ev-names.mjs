// Ordinary battery-electric passenger cars named in Annex 5, sheet 2.
// The ministry list, the registration and the S-NOTE catalog name one car
// differently ('EV6 항속형' / 'EV6', '현대자동차' / '제네시스'). A family only
// links those names. It never proves eligibility: every certified figure of a
// listed row must still match. Trucks, vans, light and micro cars, and names
// that cover both passenger and cargo cars (PV5, STARIA) have no family.
export const evText = value => typeof value === 'string' ? value.normalize('NFKC').trim().replace(/\s+/gu,' ').toUpperCase() : '';

const makers = new Map(Object.entries({
  '테슬라':'테슬라 TESLA',
  '현대자동차':'현대자동차 현대 HYUNDAI 제네시스 GENESIS',
  '기아':'기아 기아자동차 KIA',
  '케이지모빌리티':'케이지모빌리티 KG모빌리티 KG모빌리티(쌍용) KGM 쌍용 쌍용자동차',
  '르노코리아':'르노코리아 르노코리아(삼성) 르노코리아자동차 르노삼성 르노삼성자동차 르노 RENAULT',
  '한국GM':'한국GM 한국지엠 쉐보레 쉐보레(GM대우) CHEVROLET',
  'BMW':'BMW 비엠더블유 미니 MINI 롤스로이스 ROLLS-ROYCE',
  '메르세데스벤츠':'메르세데스벤츠 메르세데스-벤츠 벤츠 MERCEDES-BENZ',
  'AUDI':'AUDI 아우디',
  '폭스바겐':'폭스바겐 VOLKSWAGEN',
  '폴스타':'폴스타 POLESTAR',
  '볼보':'볼보 VOLVO',
  '포르쉐코리아':'포르쉐코리아 포르쉐 PORSCHE',
  'BYD':'BYD 비야디',
  '스텔란티스':'스텔란티스 푸조 PEUGEOT DS 시트로엥/DS 시트로엥DS 지프 짚 JEEP',
  '지엠아시아퍼시픽지역본부':'지엠아시아퍼시픽지역본부 캐딜락 CADILLAC',
  '토요타':'토요타 도요타 TOYOTA 렉서스 LEXUS',
  '닛산':'닛산 NISSAN',
  '지커인텔리전트테크놀로지코리아':'지커인텔리전트테크놀로지코리아 지커 ZEEKR',
  '로터스카스코리아':'로터스카스코리아 로터스 LOTUS',
  '케이모터':'케이모터 MG'
}).flatMap(([name,list]) => list.split(' ').map(alias => [evText(alias),evText(name)])));
export const evMaker = make => makers.get(evText(make)) || evText(make);

const families = {
  '테슬라':[[/^(?:MODEL|모델) ?([3YSX])(?: |$)/,'MODEL $1']],
  '현대자동차':[
    [/^(?:아이오닉|IONIQ) ?([569])(?: ?N)?(?: |$)/,'아이오닉 $1'],
    [/^아이오닉(?: 일렉트릭(?: |$)|$)/,'아이오닉'],
    [/^(?:코나|KONA)(?: (?:일렉트릭|ELECTRIC|EV)(?: |$)|$)/,'코나'],
    [/^(?:일렉트리파이드 |ELECTRIFIED )?(GV60|GV70|GV90|G80)(?: |$)/,'$1'],
    [/^캐스퍼 일렉트릭(?: |$)/,'캐스퍼 일렉트릭']
  ],
  '기아':[
    [/^EV([34569])(?: |$)/,'EV$1'],
    [/^니로 플러스(?: |$)/,'니로 플러스'],
    [/^니로(?: EV(?: |$)|$)/,'니로'],
    [/^쏘울(?: (?:부스터 )?EV(?: |$)|$)/,'쏘울']
  ],
  '케이지모빌리티':[
    [/^토레스 EVX(?: |$)/,'토레스 EVX'],
    [/^코란도 (?:EV|E-?MOTION|이모션)(?: |$)/,'코란도 EV']
  ],
  '르노코리아':[
    [/^SM3 Z\.?E\.?(?: |$)/,'SM3 ZE'], [/^(?:ZOE|조에)(?: |$)/,'ZOE'], [/^(?:SCENIC|세닉)(?: |$)/,'SCENIC']
  ],
  '한국GM':[
    [/^(?:뉴 )?(?:BOLT|볼트) EV(?: |$)/,'BOLT EV'], [/^(?:BOLT|볼트) EUV(?: |$)/,'BOLT EUV'],
    [/^(?:이쿼녹스|EQUINOX) EV(?: |$)/,'이쿼녹스 EV']
  ],
  'BMW':[
    [/^I(3|4|5|7|X1|X2|X3|X)(?: |$)/,'I$1'],
    [/^(?:JOHN COOPER WORKS )?(?:ACEMAN|에이스맨)(?: |$)/,'ACEMAN'],
    [/^COUNTRYMAN (?:E|SE)(?: |$)|^(?:쿠퍼 )?컨트리맨 일렉트릭(?: |$)/,'COUNTRYMAN'],
    [/^COOPER SE(?: |$)|^JOHN COOPER WORKS E(?: |$)|^쿠퍼 (?:SE|일렉트릭)(?: |$)/,'COOPER'],
    [/^(?:BLACK BADGE )?(?:SPECTRE|스펙터)(?: |$)/,'SPECTRE']
  ],
  '메르세데스벤츠':[
    [/^(?:MERCEDES-MAYBACH )?EQ([ABES])(?: |\d|$)/,'EQ$1'],
    [/^CLA 2(?:00|50\+)(?: |$)/,'CLA'], [/^GLC 300 4MATIC(?: |$)/,'GLC'], [/^GLB 250\+(?: |$)/,'GLB']
  ],
  'AUDI':[[/^(S?Q[468]|[AS]6)(?: .*)? E-(?:TRON|트론)(?: |$)/,'$1'], [/^(?:RS |S )?E-(?:TRON|트론) GT(?: |$)/,'E-TRON GT']],
  '폭스바겐':[[/^ID\.([45])(?: |$)/,'ID.$1']],
  '폴스타':[[/^(?:POLESTAR |폴스타 )?([234])(?: |$)/,'POLESTAR $1']],
  '볼보':[
    [/^EX ?30(?:CC)?(?: |$)/,'EX30'], [/^EX ?(40|90)(?: |$)/,'EX$1'], [/^ES90(?: |$)/,'ES90'],
    [/^(C40|XC40) (?:RECHARGE|리차지)(?: |$)/,'$1']
  ],
  '포르쉐코리아':[
    [/^(?:타이칸|TAYCAN)(?: |$)/,'타이칸'], [/^(?:마칸|MACAN)(?: |$)/,'마칸'],
    [/^카이엔(?: S)?(?: (?:COUPE|쿠페))? 일렉트릭(?: |$)/,'카이엔 일렉트릭']
  ],
  'BYD':[
    [/^(?:ATTO|아토) ?3(?: |$)/,'ATTO3'], [/^(?:DOLPHIN|돌핀)(?: |$)/,'DOLPHIN'],
    [/^(?:SEALION|씨라이언) 7(?: |$)/,'SEALION 7'], [/^(?:SEAL|씰)(?: |$)/,'SEAL']
  ],
  '스텔란티스':[
    [/^E-?(208|2008)(?: |$)/,'E-$1'], [/^DS3 (?:(?:CROSSBACK|크로스백)(?: |$)|E-TENSE(?: |$))/,'DS3'],
    [/^(?:AVENGER|어벤저)(?: |$)/,'AVENGER']
  ],
  '지엠아시아퍼시픽지역본부':[[/^(?:LYRIQ|리릭)(?: |$)/,'LYRIQ'], [/^(?:VISTIQ|비스틱)(?: |$)/,'VISTIQ']],
  '토요타':[[/^(ES350E|ES500E|RZ450E|RZ500E|UX300E)(?: |$)/,'$1']],
  '닛산':[[/^(?:LEAF|리프)(?: |$)/,'LEAF']],
  '지커인텔리전트테크놀로지코리아':[[/^(7X|7GT)(?: |$)/,'$1']],
  '로터스카스코리아':[[/^(?:EMEYA|에메야)(?: |$)/,'EMEYA']],
  '케이모터':[[/^ZS EV(?: |$)/,'ZS EV']]
};
// A cargo conversion or hybrid of the same name is a different tax class.
const other = /하이브리드|HYBRID|PHEV|PLUG-?IN|플러그인|(?:^| )(?:VAN|밴|카고|CARGO|픽업|트럭)(?: |$)/;
const brands = [...makers.keys()].sort((a,b) => b.length-a.length);

export function evFamily(make, name) {
  const maker = evMaker(make);
  let model = evText(name).replace(/^(?:(?:더 뉴|디 올 뉴|올 뉴|THE NEW|ALL NEW) )+/,'');
  if (!model || other.test(model)) return null;
  for (const brand of brands)
    if (makers.get(brand) === maker && model.startsWith(brand+' ') && brand !== 'DS') { model = model.slice(brand.length+1); break; }
  model = model.replace(/^(?:(?:더 뉴|디 올 뉴|올 뉴) )+/,'');
  for (const [pattern,key] of families[maker] || []) {
    const match = pattern.exec(model);
    if (match) return maker+' '+key.replace('$1',match[1] || '');
  }
  return null;
}
