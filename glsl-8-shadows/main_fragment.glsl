#version 300 es
precision highp float;          // Висока точність для обчислень
precision highp sampler2DShadow; // Висока точність для семплера тіней

// Вхідні дані
in vec2 v_texcoord;
in vec3 v_worldNormal;
in vec4 v_lightSpacePos; // Позиція в кліп-просторі світла

// Uniforms
uniform sampler2D u_texture;        // Дифузна текстура
uniform sampler2DShadow u_shadowMap; // Семплер карти тіней (з порівнянням)
uniform vec3 u_lightDirection;    // Напрямок ДО світла
uniform vec3 u_lightColor;        // Колір світла

// Вихідний колір
out vec4 fragColor;

// Функція розрахунку тіньового фактора
float calculateShadowFactor(vec4 lightSpacePos, float bias) {
    // 1. Перспективне ділення -> NDC [-1, 1]
    vec3 projCoords = lightSpacePos.xyz / lightSpacePos.w;

    // 2. Перетворення в текстурні координати [0, 1] та глибину [0, 1]
    vec3 texCoords = projCoords * 0.5 + 0.5;

    // Перевірка виходу за межі карти тіней [0, 1]
    // (включаючи перевірку глибини > 1)
    // Якщо поза межами - фрагмент не в тіні
    if (any(lessThan(texCoords.xy, vec2(0.0))) || any(greaterThan(texCoords.xy, vec2(1.0))) || texCoords.z > 1.0) {
        return 1.0; // Освітлений
    }

    // 3. Порівняння глибини за допомогою texture() для sampler2DShadow
    // Автоматично порівнює texCoords.z (поточна глибина - bias) з значенням у карті тіней.
    // Повертає 1.0, якщо поточна глибина <= глибини в карті (не в тіні), інакше 0.0 (в тіні).
    float shadow = texture(u_shadowMap, vec3(texCoords.xy, texCoords.z - bias));

    return shadow;
}

void main() {
    // Базовий колір
    vec4 baseColor = texture(u_texture, v_texcoord);

    // Освітлення Ламберта
    vec3 normal = normalize(v_worldNormal);
    float diffuseFactor = max(dot(normal, u_lightDirection), 0.0);
    vec3 diffuse = u_lightColor * diffuseFactor;

    // Фонове освітлення
    vec3 ambient = vec3(0.2) * baseColor.rgb; // Збільшимо ambient

    // Розрахунок тіні
    float shadowBias = 0.005; // !!! Значення bias критичне, підбирається експериментально !!!
    float shadowFactor = calculateShadowFactor(v_lightSpacePos, shadowBias);

    // Кінцевий колір: змішуємо освітлення, тінь та фонове світло
    vec3 finalRgb = ambient + baseColor.rgb * diffuse * shadowFactor;

    fragColor = vec4(finalRgb, baseColor.a);
    // fragColor = vec4(vec3(shadowFactor), 1.0); // DEBUG: Показати тільки тінь
}
