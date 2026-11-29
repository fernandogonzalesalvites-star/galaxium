import { describeTilt, formatTilt, parseTilt, TILT_EXAMPLES, TILT_MAX, TILT_MIN } from '../sim/rotation';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = className;
  if (text) e.textContent = text;
  return e;
}

/**
 * Edición de la inclinación del eje de un planeta: un campo en grados con su
 * deslizador, ejemplos y una frase que dice cómo girará (de lado, al revés…).
 */
export function showTiltDialog(
  parent: HTMLElement,
  opts: { name: string; degrees: number },
  h: { onApply(degrees: number): void; onCancel(): void },
): void {
  const backdrop = el('div', 'editor-backdrop');
  const panel = el('div', 'editor tilt-dialog');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', `Inclinación de ${opts.name}`);
  const title = el('div', 'editor-title');
  title.append(el('strong', '', `Inclinación de ${opts.name}`), el('span', 'editor-kind', `Ahora: ${formatTilt(opts.degrees)}`));

  const field = el('label', 'editor-field');
  field.append(el('span', 'editor-field-head', 'Inclinación del eje (grados)'));
  const input = el('input', 'editor-text');
  input.type = 'text';
  input.inputMode = 'decimal';
  input.value = String(opts.degrees).replace('.', ',');
  const slider = el('input', 'editor-range');
  slider.type = 'range';
  slider.min = String(TILT_MIN);
  slider.max = String(TILT_MAX);
  slider.step = '1';
  slider.value = String(Math.round(opts.degrees));
  slider.setAttribute('aria-label', 'Inclinación del eje');
  const how = el('span', 'rotation-flat');
  const help = el('span', 'editor-note', `0° = eje derecho · 90° = gira de lado · más de 170° = gira al revés`);
  const error = el('span', 'rotation-error hidden');
  error.setAttribute('role', 'alert');
  field.append(input, slider, how, help, error);

  const render = () => {
    const r = parseTilt(input.value);
    how.textContent = 'degrees' in r ? describeTilt(r.degrees) : '';
  };
  const clearError = () => {
    error.classList.add('hidden');
    input.removeAttribute('aria-invalid');
  };
  input.oninput = () => {
    clearError();
    const r = parseTilt(input.value);
    if ('degrees' in r) slider.value = String(Math.round(r.degrees));
    render();
  };
  slider.oninput = () => {
    clearError();
    input.value = slider.value;
    render();
  };

  const examples = el('div', 'editor-surface-chips');
  for (const ex of TILT_EXAMPLES) {
    const b = el('button', 'editor-chip', `${ex.label} ${formatTilt(ex.degrees)}`);
    b.type = 'button';
    b.onclick = () => {
      input.value = String(ex.degrees).replace('.', ',');
      slider.value = String(Math.round(ex.degrees));
      clearError();
      render();
    };
    examples.append(b);
  }
  const exField = el('div', 'editor-field');
  exField.append(el('span', 'editor-field-head', 'Ejemplos'), examples);

  const close = () => backdrop.remove();
  const apply = el('button', 'hud-btn editor-apply', 'Aplicar');
  apply.onclick = () => {
    const r = parseTilt(input.value);
    if ('error' in r) {
      // Dice cómo arreglarlo y no borra lo escrito
      error.textContent = r.error;
      error.classList.remove('hidden');
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    close();
    h.onApply(r.degrees);
  };
  const cancel = el('button', 'hud-btn', 'Cancelar');
  cancel.onclick = () => {
    close();
    h.onCancel();
  };
  const actions = el('div', 'editor-actions');
  actions.append(cancel, apply);
  input.onkeydown = (e) => {
    if (e.key === 'Enter') apply.click();
    if (e.key === 'Escape') cancel.click();
  };
  backdrop.onclick = (e) => {
    if (e.target === backdrop) cancel.click();
  };

  panel.append(title, field, exField, actions);
  backdrop.append(panel);
  parent.append(backdrop);
  render();
  input.select();
}
