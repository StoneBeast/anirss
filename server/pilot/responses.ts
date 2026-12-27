import { Type } from 'typebox';

export const okResponse = { response: { 200: Type.Object({ ok: Type.Literal(true) }) } };
export const logoutResponse = {
  response: { 200: Type.Object({ ok: Type.Literal(true), pauseBypass: Type.Boolean() }) },
};
