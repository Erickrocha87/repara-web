import { describe, expect, it } from "vitest";

import { trilhaDoCaminho } from "./trilha";

describe("trilhaDoCaminho", () => {
  it("gives the section alone on a section page", () => {
    expect(trilhaDoCaminho("/demandas")).toEqual([{ rotulo: "Fila de demandas" }]);
    expect(trilhaDoCaminho("/revisao")).toEqual([{ rotulo: "Em revisão" }]);
    expect(trilhaDoCaminho("/mapa")).toEqual([{ rotulo: "Mapa" }]);
    expect(trilhaDoCaminho("/admin/servidores")).toEqual([{ rotulo: "Servidores" }]);
  });

  it("links the section and names the item on an item page", () => {
    expect(trilhaDoCaminho("/demandas/3222")).toEqual([
      { rotulo: "Fila de demandas", href: "/demandas" },
      { rotulo: "Demanda #3222" },
    ]);
    expect(trilhaDoCaminho("/revisao/77")).toEqual([
      { rotulo: "Em revisão", href: "/revisao" },
      { rotulo: "Ocorrência #77" },
    ]);
  });

  it("ignores a trailing slash, the query and the hash", () => {
    expect(trilhaDoCaminho("/demandas/?pagina=2")).toEqual([{ rotulo: "Fila de demandas" }]);
    expect(trilhaDoCaminho("/demandas/9#ocorrencias")).toEqual([
      { rotulo: "Fila de demandas", href: "/demandas" },
      { rotulo: "Demanda #9" },
    ]);
  });

  it("gives nothing for an unknown path or a look-alike prefix", () => {
    expect(trilhaDoCaminho("/")).toEqual([]);
    expect(trilhaDoCaminho("/demandasx")).toEqual([]);
  });
});
