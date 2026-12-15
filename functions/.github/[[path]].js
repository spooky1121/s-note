// S1-04: /.github is development material, not part of the website.
import { blockedPathResponse } from '../_shared/blocked-path.mjs';
export const onRequest = () => blockedPathResponse();
