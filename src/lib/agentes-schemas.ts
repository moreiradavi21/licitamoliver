import { z } from "zod";

export const buscarSchema = z.object({
  buscaId: z.string().uuid().nullable().optional(),
  termos: z.array(z.string().trim().min(2).max(80)).min(1).max(20),
  ufs: z
    .array(z.string().regex(/^[A-Z]{2}$/))
    .max(27)
    .default([]),
  valorMinimo: z.number().nonnegative().nullable().optional(),
  valorMaximo: z.number().nonnegative().nullable().optional(),
});
export type BuscarInput = z.infer<typeof buscarSchema>;

export const analisarSchema = z.object({
  resultadoId: z.string().uuid(),
  nichoId: z.string().uuid().nullable().optional(),
});
export type AnalisarInput = z.infer<typeof analisarSchema>;
