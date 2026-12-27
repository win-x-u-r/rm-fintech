// Serves the built site and sends contact form posts to the same handler Cloudflare Pages would use.
import { onRequestPost } from '../functions/api/contact.js';
import { serveVideo } from './video.js';
import videos from './video-manifest.json'; // written by the build

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (Object.hasOwn(videos, pathname)) return serveVideo(request, env, pathname, videos[pathname]);
    if (pathname === '/api/contact') {
      if (request.method === 'POST') return onRequestPost({ request, env });
      return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });
    }
    return env.ASSETS.fetch(request);
  },
};
