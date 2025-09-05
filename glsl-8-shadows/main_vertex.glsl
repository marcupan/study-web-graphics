#version 300 es

// Вхідні атрибути
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec2 a_texcoord;
layout(location = 2) in vec3 a_normal;

// Uniforms
uniform mat4 u_modelMatrix;
uniform mat4 u_cameraMatrix; // Матриця виду-проєкції КАМЕРИ
uniform mat4 u_lightMatrix;  // Матриця виду-проєкції СВІТЛА
uniform mat3 u_normalMatrix; // Матриця для трансформації нормалей

// Вихідні дані для фрагментного шейдера
out vec2 v_texcoord;
out vec3 v_worldNormal;
out vec4 v_lightSpacePos; // Позиція в кліп-просторі СВІТЛА

void main() {
    // Розрахунок світової позиції
    vec4 worldPosition = u_modelMatrix * vec4(a_position, 1.0);

    // 1. Розрахунок позиції для камери (основний рендеринг)
    gl_Position = u_cameraMatrix * worldPosition;

    // 2. Розрахунок позиції для перевірки тіні (у кліп-просторі світла)
    v_lightSpacePos = u_lightMatrix * worldPosition;

    // 3. Трансформація нормалі у світовий простір
    v_worldNormal = normalize(u_normalMatrix * a_normal);

    // 4. Передача текстурних координат
    v_texcoord = a_texcoord;
}
