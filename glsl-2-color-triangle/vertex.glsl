#version 300 es

// Вхідні атрибути з явними локаціями
layout(location = 0) in vec2 a_position; // Позиція вершини
layout(location = 1) in vec4 a_color;    // Колір вершини (RGBA)

// Вихідна змінна (varying) для передачі кольору у фрагментний шейдер
out vec4 v_color;

void main() {
    // Встановлюємо позицію вершини
    gl_Position = vec4(a_position, 0.0, 1.0);
    // Передаємо колір вершини без змін для інтерполяції
    v_color = a_color;
}
