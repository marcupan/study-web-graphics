#version 300 es

// Вхідний атрибут: позиція вершини (2D)
// layout(location = 0) - явне вказання індексу атрибута (не обов'язково, але корисно)
layout(location = 0) in vec2 a_position;

// Основна функція
void main() {
    // Вихідна позиція в кліп-просторі [-1, 1]
    gl_Position = vec4(a_position, 0.0, 1.0); // z=0, w=1
}
