#version 300 es
precision mediump float;

// Вхідні дані з вершинного шейдера
in vec2 v_texcoord;
in vec3 v_worldNormal; // Інтерпольована світова нормаль

// Uniforms
uniform sampler2D u_texture;        // Текстура
uniform vec3 u_lightDirection;    // Нормалізований напрямок ДО джерела світла
uniform vec3 u_lightColor;        // Колір світла

// Вихідний колір фрагмента
out vec4 fragColor;

void main() {
    // Базовий колір з текстури
    vec4 baseColor = texture(u_texture, v_texcoord);

    // Нормалізуємо нормаль (важливо після інтерполяції)
    vec3 normal = normalize(v_worldNormal);

    // Розрахунок дифузного освітлення Ламберта
    // Скалярний добуток показує, наскільки нормаль співнаправлена зі світлом
    // max(..., 0.0) запобігає від'ємному освітленню
    float diffuseFactor = max(dot(normal, u_lightDirection), 0.0);

    // Кінцевий дифузний колір
    vec3 diffuse = u_lightColor * diffuseFactor;

    // Додамо невелике фонове (ambient) освітлення
    // Це допоможе побачити щось у повністю затінених областях
    vec3 ambient = vec3(0.1) * baseColor.rgb; // Наприклад, 10% від базового кольору

    // Комбінуємо освітлення: (БазовийКолір * ДифузнеСвітло) + ФоновеСвітло
    vec3 finalRgb = baseColor.rgb * diffuse + ambient;

    // Встановлюємо кінцевий колір фрагмента, зберігаючи альфа-канал текстури
    fragColor = vec4(finalRgb, baseColor.a);
}
