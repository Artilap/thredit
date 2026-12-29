import * as THREE from 'three';

const SPRITE_SIZE = 128;

/**
 * Спрайт с круглой подложкой и буквой оси (X/Y/Z) — подписи на гизмо
 * без внешних текстур и загрузчиков шрифтов. Вызывающий код отвечает за dispose.
 */
export function createAxisLabelSprite(text: string, background: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = SPRITE_SIZE;
  canvas.height = SPRITE_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('[thredit] 2D canvas context is unavailable');
  }
  ctx.fillStyle = background;
  ctx.beginPath();
  ctx.arc(SPRITE_SIZE / 2, SPRITE_SIZE / 2, SPRITE_SIZE / 2 - 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  // Многосимвольные подписи ('-X') — мельче, чтобы не выходили за круг
  ctx.font = `bold ${text.length > 1 ? 48 : 68}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, SPRITE_SIZE / 2, SPRITE_SIZE / 2 + 3);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.setScalar(0.36);
  return sprite;
}
