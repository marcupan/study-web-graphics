#version 300 es
precision mediump float;

// Вхідна змінна, що отримує інтерпольований колір
in vec4 v_color;

// Вихідний колір фрагмента
out vec4 fragColor;

void main() {
    // Використовуємо отриманий інтерпольований колір
    fragColor = v_color;
}
