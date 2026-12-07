/**
 * Puts a text on the clipboard (a demanda number, coordinates). The Clipboard API needs a secure
 * context (https or localhost); elsewhere a hidden textarea and `execCommand("copy")` still work.
 */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    // Permission refused or not focused: try the fallback.
  }
  try {
    const campo = document.createElement("textarea");
    campo.value = texto;
    campo.setAttribute("readonly", "");
    campo.style.position = "fixed";
    campo.style.opacity = "0";
    document.body.appendChild(campo);
    campo.select();
    const feito = document.execCommand("copy");
    campo.remove();
    return feito;
  } catch {
    return false;
  }
}
