const MARKER = "/api/frame/";

/** Trackers/ads that explode request volume when rewritten through the frame proxy. */
const BLOCKED_DOMAINS = [
  "googletagmanager.com",
  "google-analytics.com",
  "googlesyndication.com",
  "doubleclick.net",
  "googleadservices.com",
  "adservice.google.com",
  "adtrafficquality.google",
  "sharethis.com",
  "facebook.net",
  "facebook.com",
  "hotjar.com",
  "scorecardresearch.com",
  "quantserve.com",
  "adsrvr.org",
  "taboola.com",
  "outbrain.com",
  "criteo.com",
  "amazon-adsystem.com",
];

export function isBlockedProxyHost(hostname: string) {
  const host = hostname.toLowerCase();
  return BLOCKED_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

export function framePath(target: string) {
  const resolved = new URL(target);
  if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
    throw new Error("Можна відкрити лише http або https");
  }
  const proto = resolved.protocol.slice(0, -1);
  return `${MARKER}${proto}/${resolved.host}${resolved.pathname}${resolved.search}${resolved.hash}`;
}

export function targetFromProxyUrl(proxyUrl: string) {
  const url = new URL(proxyUrl);
  const rest = url.pathname.startsWith(MARKER) ? url.pathname.slice(MARKER.length) : "";
  const slash = rest.indexOf("/");
  if (slash <= 0) throw new Error("Невірна адреса");
  const proto = rest.slice(0, slash);
  if (proto !== "http" && proto !== "https") throw new Error("Можна відкрити лише http або https");
  const after = rest.slice(slash + 1);
  const hostEnd = after.indexOf("/");
  const host = hostEnd === -1 ? after : after.slice(0, hostEnd);
  const path = hostEnd === -1 ? "/" : after.slice(hostEnd);
  if (!host || host.includes("@") || /\s/.test(host)) throw new Error("Невірний хост");
  return new URL(`${proto}://${host}${path}${url.search}`);
}

export function proxied(value: string, page: string) {
  const trimmed = value.trim();
  if (!trimmed || /^(?:data:|blob:|mailto:|javascript:|#)/i.test(trimmed)) return trimmed;
  if (trimmed.includes(MARKER)) return trimmed;
  const schemeRelative = trimmed.startsWith("//");
  const absolute = /^https?:\/\//i.test(trimmed);
  const rooted = trimmed.startsWith("/");
  if (!schemeRelative && !absolute && !rooted) return trimmed;
  try {
    const resolved = schemeRelative ? new URL(`https:${trimmed}`) : new URL(trimmed, page);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return trimmed;
    if (isBlockedProxyHost(resolved.hostname)) return "about:blank";
    return framePath(resolved.toString());
  } catch {
    return trimmed;
  }
}

function realUrl(value: string, page: string) {
  if (!value || /^(?:data:|blob:|mailto:|javascript:|#)/i.test(value.trim())) return null;
  try {
    const raw = value.trim().startsWith("//") ? `https:${value.trim()}` : value.trim();
    const resolved = new URL(raw, page);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

export function rewriteSrcset(value: string, page: string) {
  return value
    .split(",")
    .map((part) => {
      const trimmed = part.trim();
      if (!trimmed) return part;
      const space = trimmed.search(/\s/);
      const url = space === -1 ? trimmed : trimmed.slice(0, space);
      const rest = space === -1 ? "" : trimmed.slice(space);
      return `${proxied(url, page)}${rest}`;
    })
    .join(", ");
}

const URL_ATTR = /^(?:href|src|action|poster|formaction|cite|data-src|data-srcset|srcset|data|xlink:href)$/i;

function rewriteAttrs(attrs: string, page: string, tag: string) {
  return attrs.replace(
    /\s([^\s=/>]+)\s*=\s*(["'])(.*?)\2/gi,
    (match, name: string, quote: string, value: string) => {
      const key = name.toLowerCase();
      if (key === "integrity") return "";
      if (key === "srcset" || key === "data-srcset") {
        return ` ${name}=${quote}${rewriteSrcset(value, page)}${quote}`;
      }
      if (!URL_ATTR.test(key)) return match;
      const embedded = tag === "iframe" || tag === "embed" || tag === "frame";
      if (embedded && (key === "src" || key === "data")) {
        const real = realUrl(value, page);
        if (!real) return match;
        return ` ${name}=${quote}${real}${quote}`;
      }
      const next = proxied(value, page);
      let browse = "";
      if ((tag === "a" || tag === "area") && key === "href") {
        const real = realUrl(value, page);
        if (real) browse = ` data-browse=${quote}${real.replace(/["']/g, "")}${quote}`;
      }
      if (next === value && !browse) return match;
      return ` ${name}=${quote}${next}${quote}${browse}`;
    },
  );
}

function rewriteTag(tag: string, page: string) {
  return tag.replace(/^<([^\s/>]+)([^>]*)>$/i, (_, name: string, attrs: string) => {
    return `<${name}${rewriteAttrs(attrs, page, name.toLowerCase())}>`;
  });
}

export function rewriteCss(css: string, page: string) {
  return css
    .replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (match, quote: string, value: string) => {
      const next = proxied(value.trim(), page);
      if (next === value.trim()) return match;
      return `url(${quote}${next}${quote})`;
    })
    .replace(/@import\s+(['"])([^'"]+)\1/gi, (match, quote: string, value: string) => {
      const next = proxied(value.trim(), page);
      if (next === value.trim()) return match;
      return `@import ${quote}${next}${quote}`;
    });
}

function pageBase(html: string, page: string) {
  const match = html.match(/<base\b[^>]*href\s*=\s*(["'])(.*?)\1/i);
  if (!match) return page;
  try {
    return new URL(match[2], page).toString();
  } catch {
    return page;
  }
}

function clientBootstrap(page: string) {
  const encoded = JSON.stringify(page).replace(/</g, "\\u003c");
  return `<script>(function(){
var PAGE=${encoded};
var PAGE_URL=new URL(PAGE);
var navigating=false;
function path(abs){
  var url=new URL(abs);
  return location.origin+"/api/frame/"+url.protocol.replace(":","")+"/"+url.host+url.pathname+url.search+url.hash;
}
function proxied(value){
  if(value==null) return value;
  var raw=String(value).trim();
  if(!raw||/^(data:|blob:|mailto:|javascript:|#)/i.test(raw)) return raw;
  if(raw.indexOf("/api/frame/")!==-1) return raw;
  var scheme=raw.slice(0,2)==="//";
  var absUrl=/^https?:\\/\\//i.test(raw);
  var rooted=raw.charAt(0)==="/";
  if(!scheme&&!absUrl&&!rooted) return raw;
  try{
    var abs=scheme?new URL("https:"+raw).href:new URL(raw,PAGE).href;
    if(!/^https?:/i.test(abs)) return raw;
    return path(abs);
  }catch(e){return raw;}
}
function proxiedSrcset(value){
  return String(value).split(",").map(function(part){
    var trimmed=part.trim();
    var space=trimmed.search(/\\s/);
    var url=space===-1?trimmed:trimmed.slice(0,space);
    var rest=space===-1?"":trimmed.slice(space);
    return proxied(url)+rest;
  }).join(", ");
}
function realHref(){
  try{return realLocationHref.get.call(window.location);}catch(e){return String(window.location);}
}
function siteUrl(){
  try{
    var current=new URL(realHref());
    var prefix="/api/frame/";
    if(current.pathname.indexOf(prefix)!==0) return new URL(PAGE);
    var rest=current.pathname.slice(prefix.length);
    var protoEnd=rest.indexOf("/");
    if(protoEnd<=0) return new URL(PAGE);
    var proto=rest.slice(0,protoEnd);
    var after=rest.slice(protoEnd+1);
    var hostEnd=after.indexOf("/");
    var host=hostEnd<0?after:after.slice(0,hostEnd);
    var pathPart=hostEnd<0?"/":after.slice(hostEnd);
    return new URL(proto+"://"+host+pathPart+current.search+current.hash);
  }catch(e){return new URL(PAGE);}
}
function frameNavigate(url){
  try{
    var target=new URL(String(url),siteUrl().href);
    if(!/^https?:/i.test(target.href)) return null;
    var current=siteUrl();
    if(target.href===current.href) return null;
    return path(target.href);
  }catch(e){return null;}
}
function go(url){
  var next=frameNavigate(url);
  if(!next||navigating) return;
  if(next===realHref()) return;
  navigating=true;
  try{realLocationAssign.call(window.location,next);}finally{setTimeout(function(){navigating=false;},0);}
}
function hook(ctor,prop,mapper){
  if(!ctor) return;
  var desc=Object.getOwnPropertyDescriptor(ctor.prototype,prop);
  if(!desc||!desc.set||!desc.get) return;
  Object.defineProperty(ctor.prototype,prop,{configurable:true,enumerable:desc.enumerable,get:function(){return desc.get.call(this);},set:function(value){desc.set.call(this,(mapper||proxied)(value));}});
}
hook(window.HTMLImageElement,"src");
hook(window.HTMLScriptElement,"src");
hook(window.HTMLLinkElement,"href");
hook(window.HTMLMediaElement,"src");
hook(window.HTMLSourceElement,"src");
hook(window.HTMLSourceElement,"srcset",proxiedSrcset);
hook(window.HTMLImageElement,"srcset",proxiedSrcset);
hook(window.HTMLEmbedElement,"src");
hook(window.HTMLObjectElement,"data");
hook(window.HTMLAnchorElement,"href");
hook(window.HTMLFormElement,"action");
hook(window.HTMLVideoElement,"poster");
if(window.HTMLIFrameElement){ hook(window.HTMLIFrameElement,"src",proxied); }
var setAttribute=Element.prototype.setAttribute;
Element.prototype.setAttribute=function(name,value){
  var key=String(name).toLowerCase();
  var tag=this.tagName||"";
  if((tag==="IFRAME"||tag==="EMBED"||tag==="FRAME")&&(key==="src"||key==="data")) value=proxied(value);
  else if(key==="srcset"||key==="data-srcset") value=proxiedSrcset(value);
  else if(/^(href|src|action|poster|formaction|cite|data-src|data)$/.test(key)) value=proxied(value);
  return setAttribute.call(this,name,value);
};
var open=XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open=function(method,url){
  return open.apply(this,[method,proxied(url)].concat([].slice.call(arguments,2)));
};
var origFetch=window.fetch;
window.fetch=function(input,init){
  if(typeof input==="string"||input instanceof URL) return origFetch.call(this,proxied(String(input)),init);
  if(input&&typeof input.url==="string"){
    try{return origFetch.call(this,new Request(proxied(input.url),input),init);}catch(e){}
  }
  return origFetch.call(this,input,init);
};
if(navigator.serviceWorker){
  navigator.serviceWorker.register=function(){return Promise.reject(new Error("disabled"));};
}
var push=history.pushState;
history.pushState=function(state,title,url){
  if(url==null) return push.call(this,state,title,url);
  var next=frameNavigate(url);
  return push.call(this,state,title,next||realHref());
};
var replace=history.replaceState;
history.replaceState=function(state,title,url){
  if(url==null) return replace.call(this,state,title,url);
  var next=frameNavigate(url);
  return replace.call(this,state,title,next||realHref());
};
var locProto=Location.prototype;
var realLocationHref=Object.getOwnPropertyDescriptor(locProto,"href")||Object.getOwnPropertyDescriptor(window.location,"href");
var realLocationAssign=locProto.assign.bind(window.location);
var realLocationReplace=locProto.replace.bind(window.location);
function spoof(getter){
  return {configurable:true,enumerable:true,get:getter};
}
try{
  Object.defineProperty(locProto,"href",{
    configurable:true,enumerable:true,
    get:function(){return siteUrl().href;},
    set:function(value){go(value);}
  });
  Object.defineProperty(locProto,"pathname",Object.assign(spoof(function(){return siteUrl().pathname;}),{
    set:function(value){var cur=siteUrl(); go(cur.origin+String(value)+cur.search+cur.hash);}
  }));
  Object.defineProperty(locProto,"search",Object.assign(spoof(function(){return siteUrl().search;}),{
    set:function(value){var cur=siteUrl(); go(cur.origin+cur.pathname+String(value)+cur.hash);}
  }));
  Object.defineProperty(locProto,"hash",Object.assign(spoof(function(){return siteUrl().hash;}),{
    set:function(value){var cur=siteUrl(); go(cur.origin+cur.pathname+cur.search+String(value));}
  }));
  Object.defineProperty(locProto,"host",spoof(function(){return siteUrl().host;}));
  Object.defineProperty(locProto,"hostname",spoof(function(){return siteUrl().hostname;}));
  Object.defineProperty(locProto,"origin",spoof(function(){return siteUrl().origin;}));
  Object.defineProperty(locProto,"protocol",spoof(function(){return siteUrl().protocol;}));
  Object.defineProperty(locProto,"port",spoof(function(){return siteUrl().port;}));
  locProto.assign=function(url){go(url);};
  locProto.replace=function(url){
    var next=frameNavigate(url);
    if(!next||navigating) return;
    if(next===realHref()) return;
    navigating=true;
    try{realLocationReplace(next);}finally{setTimeout(function(){navigating=false;},0);}
  };
}catch(e){}
document.addEventListener("click",function(event){
  if(event.defaultPrevented) return;
  var node=event.target;
  while(node&&node.tagName!=="A"&&node.tagName!=="AREA") node=node.parentElement;
  if(!node) return;
  var browse=node.getAttribute("data-browse");
  if(browse){
    event.preventDefault();
    try{parent.postMessage({type:"cursor-mobile-browse",url:browse},new URL(realHref()).origin);}catch(e){}
    return;
  }
  var href=node.getAttribute("href");
  if(!href||/^(mailto:|javascript:|#)/i.test(href.trim())) return;
  if(node.hasAttribute("download")) return;
  var next=frameNavigate(href);
  if(!next) return;
  event.preventDefault();
  go(href);
},true);
document.addEventListener("submit",function(event){
  var form=event.target;
  if(!form) return;
  var action=form.getAttribute("action")||form.action||PAGE;
  var next=frameNavigate(action);
  if(next) form.setAttribute("action",next);
},true);
})();</script>`;
}

export function rewriteSvg(svg: string, page: string) {
  const withCss = svg.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (block, body: string) =>
    block.replace(body, () => rewriteCss(body, page)),
  );
  return withCss.replace(
    /\s(?:href|xlink:href|src)\s*=\s*(["'])(.*?)\1/gi,
    (match, quote: string, value: string) => {
      const next = proxied(value, page);
      if (next === value) return match;
      const attr = match.slice(0, match.indexOf(quote));
      return `${attr}${quote}${next}${quote}`;
    },
  );
}

export function rewriteHtml(html: string, page: string) {
  const base = pageBase(html, page);
  let next = html.replace(/<base\b[^>]*>/gi, "");
  next = next.replace(/<meta\b[^>]*http-equiv\s*=\s*(["'])content-security-policy\1[^>]*>/gi, "");
  next = next.replace(/<meta\b[^>]*content\s*=\s*(["'])[^"']*content-security-policy[^"']*\1[^>]*>/gi, "");
  const kept: string[] = [];
  const hold = (value: string) => {
    kept.push(value);
    return `%%PHBLOCK${kept.length - 1}%%`;
  };
  next = next.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (block) =>
    hold(block.replace(/<script\b([^>]*)>/i, (_, attrs: string) => `<script${rewriteAttrs(attrs, base, "script")}>`)),
  );
  next = next.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, (block) =>
    hold(
      block.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/i, (_, attrs: string, body: string) => {
        return `<style${rewriteAttrs(attrs, base, "style")}>${rewriteCss(body, base)}</style>`;
      }),
    ),
  );
  next = next.replace(/<[a-zA-Z][\w:-]*\b[^>]*>/g, (tag) => rewriteTag(tag, base));
  next = next.replace(/%%PHBLOCK(\d+)%%/g, (_, index: string) => kept[Number(index)] ?? "");
  const boot = clientBootstrap(base);
  if (/<head[^>]*>/i.test(next)) return next.replace(/<head[^>]*>/i, (match) => `${match}${boot}`);
  return `${boot}${next}`;
}

export function youtubeEmbed(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, "");
  if (host === "youtu.be") {
    const id = url.pathname.split("/").filter(Boolean)[0] ?? "";
    return /^[\w-]{6,}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
  }
  if (host !== "youtube.com" && host !== "m.youtube.com" && host !== "youtube-nocookie.com" && host !== "music.youtube.com") {
    return null;
  }
  const embed = url.pathname.match(/^\/embed\/([\w-]{6,})/);
  if (embed) return `https://www.youtube-nocookie.com/embed/${embed[1]}`;
  const shorts = url.pathname.match(/^\/shorts\/([\w-]{6,})/);
  if (shorts) return `https://www.youtube-nocookie.com/embed/${shorts[1]}`;
  const watch = url.searchParams.get("v") ?? "";
  if (url.pathname === "/watch" && /^[\w-]{6,}$/.test(watch)) {
    return `https://www.youtube-nocookie.com/embed/${watch}`;
  }
  return null;
}

export function youtubeCatalog(value: string) {
  if (youtubeEmbed(value)) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  const host = url.hostname.replace(/^www\./, "");
  return host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com";
}

export function allowsEmbed(xfo: string | null, csp: string | null, origin: string) {
  const frame = (xfo ?? "").toLowerCase();
  if (frame.includes("deny") || frame.includes("sameorigin")) return false;
  const match = (csp ?? "").match(/frame-ancestors\s+([^;]+)/i);
  if (!match) return true;
  const sources = match[1].toLowerCase().split(/\s+/).filter(Boolean);
  if (sources.includes("'none'")) return false;
  if (sources.includes("*")) return true;
  let host = "";
  try {
    host = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }
  return sources.some((source) => source.includes(host));
}
