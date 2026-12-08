import {proxyGoogleCalendar} from '../_shared/google-calendar-proxy.mjs';
export const onRequest = context => proxyGoogleCalendar(context,'callback');
