#version 300 es

// Вхідні атрибути
layout(location = 0) in vec2 a_position;  // Позиція вершини
layout(location = 1) in vec2 a_texcoord;  // Текстурні координати

// Вихідна змінна для передачі текстурних координат
out vec2 v_texcoord;

void main() {
    // Встановлюємо позицію
    gl_Position = vec4(a_position, 0.0, 1.0);
    // Передаємо текстурні координати у фрагментний шейдер
    v_texcoord = a_texcoord;
}
