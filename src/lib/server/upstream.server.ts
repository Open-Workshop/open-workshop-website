import { error } from '@sveltejs/kit';
import type { RequestEvent } from '@sveltejs/kit';
import createClient from 'openapi-fetch';
import type { paths as ManagerPaths } from '#lib/api/manager.d.ts';
import type { paths as AccessPaths } from '#lib/api/access.d.ts';
import { config } from './config.server';
import {context,propagation,trace,SpanKind,SpanStatusCode,metrics} from '@opentelemetry/api';

const SESSION_COOKIES = new Set(['accessToken','loginJS','accessJS','userID']);

export class UpstreamError extends Error {
  constructor(public status: number, public payload: unknown) {
    super(typeof payload === 'object' && payload && 'detail' in payload && typeof payload.detail === 'string'
      ? payload.detail : 'Сервис временно недоступен');
  }
}

export function failUpstream(cause: unknown): never {
  if (cause instanceof UpstreamError) {
    const status = cause.status >= 400 && cause.status <= 599 ? cause.status : 502;
    error(status, cause.message);
  }
  throw cause;
}

export function scopedCookieHeader(event: RequestEvent): string {
  return event.cookies.getAll().filter(cookie=>SESSION_COOKIES.has(cookie.name))
    .map(cookie=>`${cookie.name}=${encodeURIComponent(cookie.value)}`).join('; ');
}

export function requestClients(event: RequestEvent) {
  const settings = config();
  const headers = {cookie:scopedCookieHeader(event), accept:'application/json'};
  const transport: typeof fetch = async (input, init) => {
    const request=new Request(input,init);
    const url=new URL(request.url);
    const service=url.origin===new URL(settings.managerInternal).origin?'manager':'access';
    const span=trace.getTracer('ow.upstream').startSpan('HTTP '+request.method+' '+service,{kind:SpanKind.CLIENT,attributes:{'http.request.method':request.method,'server.address':url.hostname,'ow.upstream.service':service}});
    const headerValues:Record<string,string>={};
    propagation.inject(trace.setSpan(context.active(),span),headerValues);
    for(const [name,value] of Object.entries(headerValues))request.headers.set(name,value);
    const start=performance.now();
    let status=503;
    try {
      const response=await fetch(request,{redirect:'error',signal:AbortSignal.timeout(settings.requestTimeoutMs)});
      status=response.status;
      span.setAttribute('http.response.status_code',status);
      if(status>=400)span.setStatus({code:SpanStatusCode.ERROR});
      return response;
    }catch{
      span.setStatus({code:SpanStatusCode.ERROR});
      throw new UpstreamError(503,{detail:'Сервис временно недоступен'});
    }finally{
      metrics.getMeter('open-workshop-website').createHistogram('ow.upstream.duration',{unit:'ms'}).record(performance.now()-start,{service,method:request.method,status});
      span.end();
    }
  };
  return {
    manager:createClient<ManagerPaths>({baseUrl:settings.managerInternal, headers, fetch:transport}),
    access:createClient<AccessPaths>({baseUrl:settings.accessInternal, headers, fetch:transport})
  };
}
export function unwrap<T>(result: {data?: T; error?: unknown; response: Response}): T {
  if (!result.response.ok || result.data === undefined) throw new UpstreamError(result.response.status, result.error);
  return result.data;
}
