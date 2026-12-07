import { describe, expect, it } from "vitest";

import { iniciais, ROTULO_DO_PAPEL } from "./GestorBadge";

describe("iniciais e papel", () => {
  it("takes initials from letters only", () => {
    expect(iniciais("Ana Souza")).toBe("AS");
    expect(iniciais("Servidor (demonstração)")).toBe("SD");
    expect(iniciais("  ana-maria  d'ávila ")).toBe("AÁ");
    expect(iniciais("Madonna")).toBe("M");
    expect(iniciais("(123)")).toBe("");
  });

  it("names every role in Portuguese, never the raw constant", () => {
    expect(ROTULO_DO_PAPEL.SERVIDOR_PUBLICO).toBe("Servidor público");
    expect(ROTULO_DO_PAPEL.ADMINISTRADOR).toBe("Administrador");
  });
});
