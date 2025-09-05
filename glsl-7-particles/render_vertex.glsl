#version 300 es

// Вхідний атрибут: тільки позиція
layout(location = 0) in vec2 a_pos;
// Можна додати інші атрибути (напр., колір), якщо потрібно

// Uniform для розміру точки
uniform float u_pointSize;

void main() {
    // Встановлюємо позицію точки на екрані
    gl_Position = vec4(a_pos, 0.0, 1.0);
    // Встановлюємо розмір точки
    gl_PointSize = u_pointSize;
}
