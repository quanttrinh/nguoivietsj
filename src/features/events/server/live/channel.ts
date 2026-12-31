import { DurableObject } from "cloudflare:workers";

import { STAFF } from "./channel-url";

/** Open pages for one event. It stores nothing, and sleeps between changes. */
export class EventChannel extends DurableObject {
  /** GET connects a page. POST tells staff, and the person it is about, to load theirs again. */
  override fetch(request: Request): Response {
    const tag = new URL(request.url).pathname.slice(1);

    if (request.method === "POST") {
      for (const socket of new Set([STAFF, tag].flatMap((name) => this.ctx.getWebSockets(name)))) {
        socket.send("changed");
      }

      return new Response(null, { status: 204 });
    }

    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [tag]);

    return new Response(null, { status: 101, webSocket: client });
  }
}
