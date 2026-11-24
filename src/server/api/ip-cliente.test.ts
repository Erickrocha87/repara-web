// @vitest-environment node
import { describe, expect, it } from "vitest";

import { ipDoCliente, lerIpUnico } from "./ip-cliente";

function cab(xff?: string): Headers {
  const h = new Headers();
  if (xff !== undefined) h.set("x-forwarded-for", xff);
  return h;
}

describe("lerIpUnico", () => {
  it.each([
    ["203.0.113.7", "203.0.113.7"],
    ["  203.0.113.7  ", "203.0.113.7"],
    ["2001:db8::1", "2001:db8::1"],
    ["::1", "::1"],
    ["::ffff:203.0.113.7", "::ffff:203.0.113.7"],
  ])("aceita %j", (entrada, esperado) => {
    expect(lerIpUnico(entrada)).toBe(esperado);
  });

  it.each([
    undefined,
    null,
    "",
    "   ",
    "203.0.113.7, 198.51.100.1",
    "203.0.113.7,198.51.100.1",
    "1.2.3.4 5.6.7.8",
    "999.1.1.1",
    "1.2.3",
    "1.2.3.4:8080",
    "[2001:db8::1]",
    "[2001:db8::1]:443",
    "fe80::1%eth0",
    "unknown",
    "example.com",
    "1.2.3.4\n5.6.7.8",
    "2001:db8::1::2",
    "0".repeat(60),
  ])("recusa %j (sem IP)", (entrada) => {
    expect(lerIpUnico(entrada)).toBeUndefined();
  });
});

describe("ipDoCliente", () => {
  it("le x-forwarded-for com PAINEL_IP_CLIENTE=vercel", () => {
    expect(ipDoCliente(cab("203.0.113.7"), "vercel")).toBe("203.0.113.7");
  });

  it("devolve sem IP quando o cabecalho e uma lista", () => {
    expect(ipDoCliente(cab("203.0.113.7, 10.0.0.1"), "vercel")).toBeUndefined();
  });

  it("devolve sem IP quando o cabecalho falta ou e invalido", () => {
    expect(ipDoCliente(cab(), "vercel")).toBeUndefined();
    expect(ipDoCliente(cab("lixo"), "vercel")).toBeUndefined();
  });

  it("devolve sem IP quando o modo e desligado", () => {
    expect(ipDoCliente(cab("203.0.113.7"), "desligado")).toBeUndefined();
  });

  it("ignora cabecalhos X-Repara-* vindos do navegador", () => {
    const h = cab();
    h.set("x-repara-cliente-ip", "203.0.113.7");
    expect(ipDoCliente(h, "vercel")).toBeUndefined();
  });
});
