import { useEffect, useRef } from 'react';

// Procedural orbital mark. Composite the back arc, illuminated sphere and front arc separately.
export default function Planet() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!.getContext('2d')!;
    const PI = Math.PI;
    let seed = 12779;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    c.resetTransform();
    c.clearRect(0, 0, 1400, 450);
    c.scale(2.5, 2.5);
    c.translate(280, 90);
    function glow(x: number, y: number, r: number, hue: string) {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, hue);
      g.addColorStop(1, 'rgba(125,88,245,0)');
      c.fillStyle = g;
      c.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    glow(2, -4, 98, '#8a54fd4d');
    for (let i = 0; i < 245; i++) {
      const x = rand() * 530 - 265,
        y = rand() * 166 - 83;
      const a = Math.max(0, 1 - (Math.abs(x) / 270) ** 1.6 - (Math.abs(y) / 98) ** 2);
      c.fillStyle = 'rgba(208,188,255,' + a * rand() * 0.85 + ')';
      c.beginPath();
      c.arc(x, y, 0.23 + rand() ** 4 * 1.04, 0, 2 * PI);
      c.fill();
    }
    function star(x: number, y: number, r: number) {
      glow(x, y, 2.4 * r, '#b091ff4d');
      c.save();
      c.translate(x, y);
      c.scale(0.77, 1);
      c.fillStyle = '#e7d9ff';
      c.beginPath();
      c.moveTo(0, -r);
      for (let i = 0; i < 4; i++) {
        c.quadraticCurveTo(r * 0.08, -r * 0.08, r, 0);
        c.rotate(PI / 2);
      }
      c.fill();
      c.restore();
    }
    star(-116, -25, 5);
    star(101, 12, 4);
    star(50, -62, 3.5);
    star(-62, 51, 3);
    star(143, -31, 2.4);
    function ring(front: boolean) {
      c.save();
      c.rotate(-0.32);
      const band = c.createLinearGradient(-113, 0, 113, 0);
      ['#8466ef', '#dfcfff', '#a096f4', '#e9dfff', '#7b55d2'].forEach((v, i) =>
        band.addColorStop(i / 4, v),
      );
      c.strokeStyle = band;
      function arc(r: number, w: number, o: number) {
        c.beginPath();
        c.ellipse(0, 0, r, r * 0.186, 0, front ? 0 : PI, front ? PI : 2 * PI);
        c.lineWidth = w;
        c.globalAlpha = o;
        c.stroke();
      }
      arc(110, 0.55, 0.68);
      arc(102, 1.35, 0.87);
      arc(93, 5, 0.14);
      arc(88, 0.65, 0.55);
      for (let i = 0; i < 110; i++) arc(84 + rand() * 20, 0.07 + rand() * 0.31, 0.12 + rand() * 0.4);
      c.fillStyle = '#f3eaff';
      for (let i = 0; i < 1900; i++) {
        const t = (front ? 0 : PI) + rand() * PI,
          r = 80 + rand() * 29;
        c.globalAlpha = rand() ** 2 * 0.86;
        c.fillRect(r * Math.cos(t), r * 0.186 * Math.sin(t), rand() * 0.89, rand() * 0.76);
      }
      c.restore();
    }
    ring(false);
    c.save();
    c.beginPath();
    c.arc(0, 0, 56, 0, PI * 2);
    c.clip();
    const g = c.createRadialGradient(-36, -49, 0, -19, -16, 78);
    ['#fff2ff', '#e3d3ff', '#ba9dfb', '#946eee', '#6642ba', '#33205e', '#18122f', '#100e1d'].forEach(
      (v, i) => g.addColorStop(i / 7, v),
    );
    c.fillStyle = g;
    c.fillRect(-57, -57, 114, 114);
    const rim = c.createRadialGradient(0, 0, 48, 0, 0, 56);
    rim.addColorStop(0, '#9d6bff00');
    rim.addColorStop(0.87, '#a264ff40');
    rim.addColorStop(1, '#e5d9ffd9');
    c.fillStyle = rim;
    c.fillRect(-57, -57, 114, 114);
    const image = c.getImageData(558, 83, 284, 284),
      p = image.data;
    for (let i = 0; i < p.length; i += 4) {
      const v = (rand() + rand() - 1) * (Math.min(p[i] + 32, 112) * 0.64);
      p[i] += v;
      p[i + 1] += v;
      p[i + 2] += v;
    }
    c.putImageData(image, 558, 83);
    c.restore();
    ring(true);
    glow(-51, 33, 16, '#e6caff61');
    star(-53, 33, 4);
  }, []);
  return <canvas ref={ref} className="planet" width="1400" height="450" aria-hidden="true" />;
}
