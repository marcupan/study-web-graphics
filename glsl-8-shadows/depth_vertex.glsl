#version 300 es

// Атрибут позиції вершини
layout(location = 0) in vec3 a_position;

// Uniforms
uniform mat4 u_modelMatrix; // Матриця моделі об'єкта
uniform mat4 u_lightMatrix; // Матриця виду-проєкції СВІТЛА

void main() {
    // Трансформуємо вершину в кліп-простір світла
    gl_Position = u_lightMatrix * u_modelMatrix * vec4(a_position, 1.0);
}
