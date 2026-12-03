// simap service worker: shows a Web Push notification for a chat mention and opens the room on click.
// Plain JS, no imports, no token, no network and no caching (no fetch listener). Keep the fallback title in step
// with shellCopy.brand and the id pattern with src/lib/push/open-room.ts (src/ui/push/service-worker.test.ts guards both).
var FALLBACK_TITLE = "simap";
var ROOM_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
var ACK_TIMEOUT_MS = 1000;
var TITLE_MAX = 100;
var BODY_MAX = 200;

function isRoomId(s) {
  return typeof s === "string" && ROOM_ID_RE.test(s);
}

function cap(s, max) {
  var chars = Array.from(s);
  return chars.length <= max ? s : chars.slice(0, max - 1).join("") + "…";
}

// The URL is built from the validated id only, never from payload text.
function targetUrl(roomId, origin) {
  return origin + "/checkin" + (isRoomId(roomId) ? "?roomId=" + roomId : "");
}

function notificationFromPayload(data, origin) {
  var ok =
    data !== null &&
    typeof data === "object" &&
    data.v === 1 &&
    data.type === "chat_mention" &&
    isRoomId(data.roomId) &&
    typeof data.roomName === "string" &&
    typeof data.sender === "string" &&
    typeof data.body === "string";
  var roomId = ok ? data.roomId : null;
  return {
    title: ok ? cap(data.roomName, TITLE_MAX) : FALLBACK_TITLE,
    options: {
      body: ok ? cap(data.sender + ": " + data.body, BODY_MAX) : "",
      icon: "/icons/icon-192.png",
      tag: ok ? "room:" + roomId : "simap",
      renotify: true,
      data: { url: targetUrl(roomId, origin), roomId: roomId },
    },
  };
}

function waitForAck(port) {
  return new Promise(function (resolve) {
    var timer = setTimeout(function () {
      resolve(false);
    }, ACK_TIMEOUT_MS);
    port.onmessage = function () {
      clearTimeout(timer);
      resolve(true);
    };
  });
}

async function openRoom(data) {
  var url = data && typeof data.url === "string" ? data.url : targetUrl(null, self.location.origin);
  var roomId = data ? data.roomId : null;
  var all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  if (all.length === 0) return self.clients.openWindow(url);
  var client =
    all.find(function (c) {
      return c.focused;
    }) || all[0];
  try {
    await client.focus();
  } catch (e) {
    // focus can be refused; the message below still tells the page to open the room
  }
  if (isRoomId(roomId)) {
    var channel = new MessageChannel();
    var acked = waitForAck(channel.port1);
    try {
      client.postMessage({ type: "simap:open-room", roomId: roomId }, [channel.port2]);
      if (await acked) return undefined;
    } catch (e) {
      // fall through to navigate
    }
  }
  try {
    await client.navigate(url);
    return undefined;
  } catch (e) {
    return self.clients.openWindow(url);
  }
}

self.addEventListener("install", function () {
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", function (event) {
  var data = null;
  try {
    data = event.data ? event.data.json() : null;
  } catch (e) {
    data = null;
  }
  var n = notificationFromPayload(data, self.location.origin);
  event.waitUntil(self.registration.showNotification(n.title, n.options));
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  event.waitUntil(openRoom(event.notification.data));
});
