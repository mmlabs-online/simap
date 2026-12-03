// simap service worker: shows a Web Push notification for a chat mention (unless a visible tab already shows that
// room's chat, D106) and opens the room on click.
// Plain JS, no imports, no token, no network and no caching (no fetch listener). Keep the fallback title in step
// with shellCopy.brand, the id pattern with src/lib/push/open-room.ts and the presence message types with
// src/lib/push/presence.ts (src/ui/push/service-worker.test.ts guards all three).
var FALLBACK_TITLE = "simap";
var ROOM_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
var ACK_TIMEOUT_MS = 1000;
var PRESENCE_TIMEOUT_MS = 300;
var PRESENCE_REQUEST = "simap:presence-request";
var PRESENCE_REPLY = "simap:presence";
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

// True only for a visible client whose page says it shows this room's chat. Anything else means "show".
function shouldSuppress(reply, roomId, clientVisibility) {
  return (
    isRoomId(roomId) &&
    clientVisibility === "visible" &&
    reply !== null &&
    typeof reply === "object" &&
    reply.type === PRESENCE_REPLY &&
    reply.roomId === roomId &&
    reply.chatOpen === true &&
    reply.visible === true
  );
}

// Asks one client for its presence; resolves the reply data, or null on timeout or error. Never rejects.
function askPresence(client) {
  return new Promise(function (resolve) {
    var channel = new MessageChannel();
    var timer = setTimeout(finish, PRESENCE_TIMEOUT_MS, null);
    function finish(value) {
      clearTimeout(timer);
      channel.port1.close();
      resolve(value);
    }
    channel.port1.onmessage = function (event) {
      finish(event.data);
    };
    try {
      client.postMessage({ type: PRESENCE_REQUEST }, [channel.port2]);
    } catch (e) {
      finish(null);
    }
  });
}

// Asks all clients at once (one shared deadline); true as soon as one confirms, false when all have settled.
function anyShowsRoom(clients, roomId) {
  return new Promise(function (resolve) {
    var left = clients.length;
    clients.forEach(function (client) {
      askPresence(client).then(function (reply) {
        if (shouldSuppress(reply, roomId, client.visibilityState)) resolve(true);
        left -= 1;
        if (left === 0) resolve(false);
      });
    });
  });
}

async function handlePush(data) {
  var n = notificationFromPayload(data, self.location.origin);
  try {
    var roomId = n.options.data.roomId;
    if (isRoomId(roomId)) {
      var clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (clients.length > 0 && (await anyShowsRoom(clients, roomId))) return undefined;
    }
  } catch (e) {
    // fall through: show the notification
  }
  return self.registration.showNotification(n.title, n.options);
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
  event.waitUntil(handlePush(data));
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  event.waitUntil(openRoom(event.notification.data));
});
