#version 300 es
precision mediump float;

// Оголошення Uniform змінної для кольору
uniform vec4 u_color; // Значення буде встановлено з JavaScript

// Вихідна змінна для кольору фрагмента
out vec4 fragColor;

void main() {
    // Використовуємо колір, переданий через uniform
    fragColor = u_color;
}
