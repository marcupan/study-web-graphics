// --- Структури Uniform Буферів ---

// @group(0) - Ресурси, що змінюються рідко (раз на кадр або рідше)
struct CameraUniforms {
    view_proj_matrix: mat4x4<f32>,
};
struct LightUniforms {
    view_proj_matrix: mat4x4<f32>, // Матриця виду-проєкції для СВІТЛА
    direction: vec3<f32>,         // Нормалізований напрямок ДО світла
    color: vec3<f32>,             // Колір світла
};
@group(0) @binding(0) var<uniform> uCamera: CameraUniforms;
@group(0) @binding(1) var<uniform> uLight: LightUniforms;

// @group(1) - Ресурси, що змінюються для кожного об'єкта
struct ModelUniforms {
    model_matrix: mat4x4<f32>,
    // Можливо, нормальна матриця (inverse transpose) для коректної трансформації нормалей
    // normal_matrix: mat3x3<f32>,
};
@group(1) @binding(0) var<uniform> uModel: ModelUniforms;

// @group(2) - Ресурси для фрагментного шейдера (матеріали/текстури)
@group(2) @binding(0) var t_diffuse: texture_2d<f32>;
@group(2) @binding(1) var s_diffuse: sampler;
@group(2) @binding(2) var t_shadow_map: texture_depth_2d; // Спеціальний тип для текстури глибини
@group(2) @binding(3) var s_shadow_sampler: sampler_comparison; // Семплер для порівняння глибини


// --- Структури Входу/Виходу Вершинного Шейдера ---
struct VertexInput {
    @location(0) position: vec3f,  // Позиція в модельному просторі
    @location(1) tex_coord: vec2f,
    @location(2) normal: vec3f,
};

struct VertexOutputMain {
    @builtin(position) clip_position: vec4f, // Позиція для камери
    @location(0) tex_coord: vec2f,
    @location(1) world_normal: vec3f,
    // Позиція фрагмента в кліп-просторі СВІТЛА (для перевірки тіні)
    @location(2) light_clip_pos: vec4f,
};

// ==================================================
// === Шейдери для Проходу Глибини (Shadow Map) ===
// ==================================================

// Вершинний шейдер: просто трансформує у простір світла
@vertex
fn vs_depth(input: VertexInput) -> @builtin(position) vec4f {
    // Трансформуємо у світові координати, потім у кліп-простір світла
    let world_pos = uModel.model_matrix * vec4f(input.position, 1.0);
    return uLight.view_proj_matrix * world_pos;
}

// Фрагментний шейдер для проходу глибини НЕ ПОТРІБЕН,
// оскільки ми записуємо лише глибину. Конвеєр налаштовується без fragment stage.

// ==================================================
// === Шейдери для Основного Проходу Рендерингу ===
// ==================================================

// --- Вершинний Шейдер Основного Проходу ---
@vertex
fn vs_main(input: VertexInput) -> VertexOutputMain {
    var output: VertexOutputMain;

    // Трансформація у світовий простір
    let world_pos = uModel.model_matrix * vec4f(input.position, 1.0);

    // 1. Розрахунок позиції для камери
    output.clip_position = uCamera.view_proj_matrix * world_pos;

    // 2. Розрахунок позиції для перевірки тіні (у просторі світла)
    output.light_clip_pos = uLight.view_proj_matrix * world_pos;

    // 3. Трансформація нормалі (спрощена, без normal_matrix)
    output.world_normal = normalize((uModel.model_matrix * vec4f(input.normal, 0.0)).xyz);

    // 4. Передача текстурних координат
    output.tex_coord = input.tex_coord;

    return output;
}

// --- Фрагментний Шейдер Основного Проходу ---
@fragment
fn fs_main(input: VertexOutputMain) -> @location(0) vec4f {
    // Базовий колір з текстури
    let base_color = textureSample(t_diffuse, s_diffuse, input.tex_coord);

    // --- Розрахунок Освітлення (Ламберт) ---
    let normal = normalize(input.world_normal);
    let light_dir = uLight.direction; // Вже нормалізований
    let diffuse_factor = max(dot(normal, light_dir), 0.0);
    let diffuse_color = uLight.color * diffuse_factor;

    // --- Розрахунок Тіні ---
    // Перетворення з кліп-простору світла [-1, 1] у простір текстури [0, 1]
    // Ділимо на .w для перспективної корекції (важливо для perspective projection,
    // менш критично для ortho, але все одно робимо для універсальності)
    let light_ndc = input.light_clip_pos.xyz / input.light_clip_pos.w;
    // Перетворення в UV координати [0, 1] та глибину [0, 1]
    // Зауважте: .y інвертується (0.5 - 0.5 * y), оскільки текстурні координати часто йдуть зверху вниз.
    let light_uv_depth = vec3f(
        light_ndc.x * 0.5 + 0.5,
        light_ndc.y * -0.5 + 0.5, // Інверсія Y
        light_ndc.z               // Глибина [0, 1] (для порівняння)
    );

    // Перевірка, чи фрагмент знаходиться за межами карти тіней (не повинен бути затіненим)
    // Невеликий допуск (epsilon) важливий.
     let epsilon = 0.0001;
     if (light_uv_depth.x < epsilon || light_uv_depth.x > 1.0 - epsilon ||
         light_uv_depth.y < epsilon || light_uv_depth.y > 1.0 - epsilon ||
         light_uv_depth.z > 1.0 - epsilon) { // Якщо глибина > 1, теж не в тіні
        // Фрагмент поза картою тіней - повністю освітлений
         let final_rgb = base_color.rgb * diffuse_color;
        return vec4f(final_rgb, base_color.a);
     }


    // --- Порівняння Глибини ---
    // Використовуємо textureSampleCompare для автоматичного порівняння.
    // Вона порівнює `light_uv_depth.z` (глибина поточного фрагмента від світла)
    // з глибиною, збереженою в `t_shadow_map` на координатах `light_uv_depth.xy`.
    // Використовується функція порівняння, задана в `s_shadow_sampler` (напр., 'less-equal').
    // Повертає 1.0, якщо тест пройдено (фрагмент НЕ в тіні), і 0.0, якщо ні (фрагмент В тіні).
    // Додаємо невеликий зсув (bias) до глибини фрагмента, щоб уникнути "тіньового акне".
    let shadow_bias = 0.001; // Потрібно підбирати!
    let shadow_factor = textureSampleCompare(
        t_shadow_map,
        s_shadow_sampler,
        light_uv_depth.xy, // Координати для семплювання карти тіней
        light_uv_depth.z - shadow_bias // Глибина поточного фрагмента для порівняння
    ); // -> 0.0 (в тіні) або 1.0 (освітлений)


    // --- Кінцевий Колір ---
    // Застосовуємо тіньовий фактор до розрахованого освітлення
    // Додаємо трохи фонового світла (ambient), щоб тіні не були абсолютно чорними
    let ambient_light = vec3f(0.1, 0.1, 0.1);
    let final_rgb = base_color.rgb * (diffuse_color * shadow_factor + ambient_light);

    return vec4f(final_rgb, base_color.a);
}
