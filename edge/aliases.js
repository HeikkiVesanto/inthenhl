import { aliasTarget } from './routing.mjs';
export default {
  fetch(request) {
    const target = aliasTarget(request.url);
    return target ? Response.redirect(target, 308) : new Response('Unknown alias', { status: 404 });
  }
};
