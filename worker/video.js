// Streams the site's videos and answers byte-range requests. iPhones and Safari refuse
// to play a video without them, and Cloudflare's static hosting always sends whole files.
// The build cuts each video into parts, so a request only reads the parts it needs.
export async function serveVideo(request, env, path, video) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
  const headers = new Headers({ 'content-type': 'video/mp4', 'accept-ranges': 'bytes', etag: video.etag, 'cache-control': 'public, max-age=86400' });
  let start = 0, end = video.size - 1, status = 200;
  const range = request.headers.get('range'), ifRange = request.headers.get('if-range');
  const m = range && (!ifRange || ifRange === video.etag) && /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])); }
    else start = Math.max(0, video.size - Number(m[2]));
    if (start > end || start >= video.size) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${video.size}` } });
    status = 206;
    headers.set('content-range', `bytes ${start}-${end}/${video.size}`);
  } else if (request.headers.get('if-none-match') === video.etag) return new Response(null, { status: 304, headers });
  const length = end - start + 1;
  headers.set('content-length', String(length));
  if (request.method === 'HEAD') return new Response(null, { status, headers });

  const { readable, writable } = new FixedLengthStream(length);
  const send = async () => {
    for (let i = Math.floor(start / video.part); i * video.part <= end; i++) {
      const from = i * video.part, to = Math.min(from + video.part, video.size) - 1;
      const part = await env.ASSETS.fetch(new URL(`${path}.part${i}`, request.url));
      if (!part.ok) throw new Error(`Video part ${i} answered ${part.status}`);
      if (start <= from && end >= to) await part.body.pipeTo(writable, { preventClose: true });
      else {
        const bytes = new Uint8Array(await part.arrayBuffer(), Math.max(0, start - from), Math.min(end, to) - Math.max(start, from) + 1);
        const writer = writable.getWriter();
        await writer.write(bytes); writer.releaseLock();
      }
    }
    await writable.close();
  };
  // A viewer who skips or leaves closes the stream early, which is normal.
  send().catch((e) => writable.abort(e).catch(() => {}));
  return new Response(readable, { status, headers });
}
