import { Type } from 'typebox';

export const okResponse = { response: { 200: Type.Object({ ok: Type.Literal(true) }) } };
