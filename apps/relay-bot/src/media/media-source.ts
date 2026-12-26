import { lookup } from "node:dns/promises";
import { request } from "node:https";
import type { IncomingMessage } from "node:http";
import {
  authorizedMediaUrl,
  isPublicIPv4,
  type MediaPolicy,
} from "./media-policy.ts";

export async function openMediaSource(
  policy: MediaPolicy,
  value: string,
  signal: AbortSignal,
): Promise<IncomingMessage> {
  const url = authorizedMediaUrl(policy, value);

  const addresses = await lookup(url.hostname, {
    family: 4,
    all: true,
  });

  signal.throwIfAborted();

  if (
    addresses.length === 0 ||
    addresses.some(({ address }) => !isPublicIPv4(address))
  ) {
    throw new Error("MEDIA_ADDRESS_DENIED");
  }

  const address = addresses[0].address;

  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: "GET",
        family: 4,
        agent: false,
        signal,
        headers: {
          Accept: "*/*",
          "Accept-Encoding": "identity",
        },
        lookup: (_hostname, _options, callback) => {
          callback(null, address, 4);
        },
      },
      (response) => {
        if (response.statusCode !== 200) {
          response.destroy();
          reject(new Error("MEDIA_SOURCE_REJECTED"));
          return;
        }

        const encoding = response.headers["content-encoding"];

        if (encoding && encoding !== "identity") {
          response.destroy();
          reject(new Error("MEDIA_ENCODING_DENIED"));
          return;
        }

        resolve(response);
      },
    );

    req.once("error", reject);

    req.setTimeout(30000, () => {
      req.destroy(new Error("MEDIA_SOURCE_IDLE_TIMEOUT"));
    });

    req.end();
  });
}
