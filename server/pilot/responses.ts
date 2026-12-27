import { Type } from 'typebox';

// Store 按 typeof 判断历史 qB 快照，数组也会保留。
export const qbSnapshot = Type.Union([
  Type.Object({}, { additionalProperties: true }), Type.Array(Type.Unknown()), Type.Null(),
]);

export const okResponse = { response: { 200: Type.Object({ ok: Type.Literal(true) }) } };
export const logoutResponse = {
  response: { 200: Type.Object({ ok: Type.Literal(true), pauseBypass: Type.Boolean() }) },
};

const count = Type.Integer({ minimum: 0 });

export const checkAllResponse = {
  response: {
    202: Type.Object({ ok: Type.Literal(true), started: count, total: count, queued: count, checking: count }),
  },
};
export const clearDownloadsResponse = {
  response: { 200: Type.Object({ ok: Type.Literal(true), cleared: count }) },
};
export const deleteExtraResponse = {
  response: { 200: Type.Object({ ok: Type.Literal(true), deletedTorrent: Type.Boolean() }) },
};
export const removeSubtitlesResponse = {
  response: { 200: Type.Object({ ok: Type.Literal(true), removed: count }) },
};
