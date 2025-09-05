// Припускаємо, що gl-matrix вже підключено через HTML
// Додамо явне отримання функцій для кращої читабельності
const {mat4, mat3, vec3} = glMatrix;

// --- Додано визначення допоміжних функцій ---
function displayError(message, errorObject) {
    const errorDiv = document.getElementById('error-message');
    const infoDiv = document.getElementById('info');
    const fullMessage = errorObject ? `${message}: ${errorObject}` : message;
    if (errorDiv) {
        errorDiv.textContent = `Помилка WebGPU: ${fullMessage}`;
        errorDiv.style.display = 'block';
    }
    if (infoDiv) {
        infoDiv.textContent = 'Помилка!';
    }
    console.error(`Помилка WebGPU: ${message}`, errorObject || '');
}

function updateInfo(message) {
    const infoDiv = document.getElementById('info');
    if (infoDiv) infoDiv.textContent = message;
}

async function loadFile(url) {
    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Не вдалося завантажити файл '${url}': HTTP ${response.status} - ${response.statusText}`);
        }
        return await response.text();
    } catch (err) {
        throw new Error(`Помилка мережі при завантаженні '${url}': ${err.message}`);
    }
}

async function loadImage(url) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = (err) => reject(new Error(`Не вдалося завантажити зображення: ${url}. Помилка: ${err.message || err}`));
        // img.crossOrigin = "anonymous"; // Може знадобитись для деяких серверів/джерел
        img.src = url;
    });
}

// --- Кінець допоміжних функцій ---


// --- Основна Асинхронна Функція ---
async function main() {
    updateInfo('Ініціалізація WebGPU...');
    // 1. Ініціалізація WebGPU
    if (!navigator.gpu) {
        throw new Error("WebGPU не підтримується.");
    }
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
        throw new Error("Не вдалося отримати адаптер.");
    }
    const requiredFeatures = [];
    const supportedDepthFormats = ['depth24plus', 'depth32float']; // Бажані формати WebGPU
    let shadowDepthFormat = undefined;
    for (const format of supportedDepthFormats) { // Знаходимо найкращий підтримуваний формат глибини
        // WebGPU зазвичай не має комбінованих depth-stencil форматів так широко, як WebGL
        if (adapter.features.has(format + '-stencil8')) {
            shadowDepthFormat = format + '-stencil8';
            if (!requiredFeatures.includes(shadowDepthFormat)) requiredFeatures.push(shadowDepthFormat);
            break;
        } else if (adapter.features.has(format)) {
            shadowDepthFormat = format;
            if (!requiredFeatures.includes(shadowDepthFormat)) requiredFeatures.push(shadowDepthFormat);
            break;
        }
    }
    let mainDepthFormat = shadowDepthFormat; // Можемо використовувати той самий формат для основного рендеру

    if (!shadowDepthFormat) {
        throw new Error("Не знайдено підтримуваного формату глибини для карти тіней (depth24plus або depth32float).");
    }
    const device = await adapter.requestDevice({requiredFeatures});
    if (!device) {
        throw new Error("Не вдалося отримати пристрій.");
    }
    const canvas = document.getElementById('webgpu-canvas');
    if (!canvas) {
        throw new Error("Не знайдено Canvas.");
    }
    const context = canvas.getContext('webgpu');
    if (!context) {
        throw new Error("Не вдалося отримати контекст.");
    }
    const presentationFormat = navigator.gpu.getPreferredCanvasFormat();
    context.configure({device: device, format: presentationFormat, alphaMode: 'opaque'});
    updateInfo(`WebGPU ініціалізовано. Формат карти тіней: ${shadowDepthFormat}, Основний формат глибини: ${mainDepthFormat}`);

    // 2. Завантаження Ресурсів (Шейдер, Текстура)
    updateInfo('Завантаження ресурсів...');
    let shaderCode, imageBitmap;
    try {
        // Завантажуємо WGSL шейдер та зображення
        [shaderCode, imageBitmap] = await Promise.all([
            loadFile('shader.wgsl'), // <--- Використовуємо правильне ім'я файлу WGSL
            loadImage('texture.png')      // !!! Переконайтесь, що файл існує !!!
        ]);
        console.log("Шейдер WGSL та зображення завантажено.");
    } catch (error) {
        displayError("Не вдалося завантажити ресурси", error);
        return;
    }

    // Створюємо шейдерний модуль
    const shaderModule = device.createShaderModule({label: 'Shadow Shader Module', code: shaderCode});

    // Створюємо текстуру та семплер
    const diffuseTexture = device.createTexture({
        label: 'Diffuse Texture',
        size: [imageBitmap.width, imageBitmap.height], format: 'rgba8unorm', // Стандартний формат
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
    });
    device.queue.copyExternalImageToTexture(
        {source: imageBitmap}, {texture: diffuseTexture}, [imageBitmap.width, imageBitmap.height]
    );
    const diffuseSampler = device.createSampler({label: 'Diffuse Sampler', magFilter: 'linear', minFilter: 'linear'});


    // 3. Налаштування Сцени (Геометрія, Матриці, Світло)
    updateInfo('Налаштування сцени...');
    // --- Геометрія ---
    const planeSize = 10.0;
    const planeY = 0.0; // Підняли площину на Y=0
    // Pos(x,y,z), UV(u,v), Normal(nx,ny,nz)
    const planeVertices = new Float32Array([-planeSize, planeY, -planeSize, 0, 0, 0, 1, 0, planeSize, planeY, -planeSize, 10, 0, 0, 1, 0, -planeSize, planeY, planeSize, 0, 10, 0, 1, 0, planeSize, planeY, planeSize, 10, 10, 0, 1, 0]); // Збільшено UV для повторення
    const planeIndices = new Uint32Array([0, 1, 2, 2, 1, 3]);
    const planeVertexBuffer = device.createBuffer({
        label: 'Plane VB',
        size: planeVertices.byteLength,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
    });
    device.queue.writeBuffer(planeVertexBuffer, 0, planeVertices);
    const planeIndexBuffer = device.createBuffer({
        label: 'Plane IB',
        size: planeIndices.byteLength,
        usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST
    });
    device.queue.writeBuffer(planeIndexBuffer, 0, planeIndices);

    const squareSize = 0.5;
    // Змінимо Z координату квадрата, щоб він був перед площиною, якщо дивитись вздовж Z
    const squareZ = 0.0;
    // Pos(x,y,z), UV(u,v), Normal(nx,ny,nz)
    const squareVertices = new Float32Array([-squareSize, -squareSize, squareZ, 0, 1, 0, 0, 1, squareSize, -squareSize, squareZ, 1, 1, 0, 0, 1, squareSize, squareSize, squareZ, 1, 0, 0, 0, 1, -squareSize, squareSize, squareZ, 0, 0, 0, 0, 1]);
    const squareIndices = new Uint32Array([0, 1, 2, 0, 2, 3]);
    const squareVertexBuffer = device.createBuffer({
        label: 'Square VB',
        size: squareVertices.byteLength,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
    });
    device.queue.writeBuffer(squareVertexBuffer, 0, squareVertices);
    const squareIndexBuffer = device.createBuffer({
        label: 'Square IB',
        size: squareIndices.byteLength,
        usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST
    });
    device.queue.writeBuffer(squareIndexBuffer, 0, squareIndices);

    // Опис структури буфера вершин (однаковий для обох об'єктів)
    const vertexBufferLayout = {
        arrayStride: (3 + 2 + 3) * 4, // 32 байти
        attributes: [
            {shaderLocation: 0, offset: 0, format: 'float32x3'},         // position
            {shaderLocation: 1, offset: 3 * 4, format: 'float32x2'},     // tex_coord
            {shaderLocation: 2, offset: (3 + 2) * 4, format: 'float32x3'} // normal
        ]
    };

    // --- Матриці, Камера, Світло ---
    const cameraMatrix = mat4.create();
    const lightMatrix = mat4.create();
    const modelMatrixPlane = mat4.create();
    const modelMatrixSquare = mat4.create();
    // const normalMatrixSquare = mat3.create(); // Видалено, бо не використовується

    // Камера
    const cameraPos = [0, 3, 5]; // Змінено позицію
    mat4.perspective(cameraMatrix, 60 * Math.PI / 180, canvas.width / canvas.height, 0.1, 100.0);
    const viewMatrix = mat4.lookAt(mat4.create(), cameraPos, [0, 0.5, 0], [0, 1, 0]); // Дивимось трохи вище
    mat4.multiply(cameraMatrix, cameraMatrix, viewMatrix); // cameraMatrix = Projection * View

    // Світло (напрямлене)
    const lightPos = [5, 5, -5];
    const lightTarget = [0, 0, 0];
    const lightDirection = vec3.normalize(vec3.create(), vec3.subtract(vec3.create(), lightTarget, lightPos));
    const lightDirectionToLight = vec3.negate(vec3.create(), lightDirection);
    const lightColor = [1.0, 1.0, 0.95];
    const lightProjection = mat4.ortho(mat4.create(), -7, 7, -7, 7, 0.1, 20); // Змінено bounds
    const lightView = mat4.lookAt(mat4.create(), lightPos, lightTarget, [0, 1, 0]);
    mat4.multiply(lightMatrix, lightProjection, lightView); // lightMatrix = LightProjection * LightView

    // --- Uniform Буфери ---
    const cameraUniformBuffer = device.createBuffer({
        label: 'Camera UB',
        size: 64,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    });
    device.queue.writeBuffer(cameraUniformBuffer, 0, cameraMatrix); // Записуємо один раз, бо камера статична
    const lightUniformBufferSize = 64 + 16 + 16; // Matrix + direction + color (with padding)
    const lightUniformBuffer = device.createBuffer({
        label: 'Light UB',
        size: lightUniformBufferSize,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    });
    const lightUniformData = new Float32Array(lightUniformBufferSize / 4);
    lightUniformData.set(lightMatrix, 0);
    lightUniformData.set(lightDirectionToLight, 16);
    lightUniformData.set(lightColor, 20);
    device.queue.writeBuffer(lightUniformBuffer, 0, lightUniformData); // Записуємо один раз, бо світло статичне

    const modelUniformBufferPlane = device.createBuffer({
        label: 'Plane Model UB',
        size: 64,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    });
    device.queue.writeBuffer(modelUniformBufferPlane, 0, modelMatrixPlane);
    const modelUniformBufferSquare = device.createBuffer({
        label: 'Square Model UB',
        size: 64,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    });
    device.queue.writeBuffer(modelUniformBufferSquare, 0, modelMatrixSquare); // Початкова матриця


    // 4. Налаштування Ресурсів для Тіней
    updateInfo('Налаштування ресурсів для тіней...');
    const SHADOW_MAP_SIZE = 1024;
    // --- Текстура Глибини для Карти Тіней ---
    const shadowDepthTexture = device.createTexture({
        label: 'Shadow Depth Texture',
        size: [SHADOW_MAP_SIZE, SHADOW_MAP_SIZE],
        format: shadowDepthFormat, // Використовуємо знайдений формат
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    const shadowDepthTextureView = shadowDepthTexture.createView();

    // --- Семплер Порівняння для Карти Тіней ---
    const shadowSampler = device.createSampler({
        label: 'Shadow Comparison Sampler',
        compare: 'less-equal', // Функція порівняння
        // Можна додати фільтрацію, якщо потрібно (mag/min filter)
        // magFilter: 'linear', minFilter: 'linear',
    });

    // --- Текстура Глибини для Основного Проходу ---
    // Потрібна для Z-тестування під час основного рендерингу
    let mainDepthTexture = device.createTexture({
        label: 'Main Depth Texture',
        size: [canvas.width, canvas.height],
        format: mainDepthFormat, // Використовуємо знайдений формат
        usage: GPUTextureUsage.RENDER_ATTACHMENT
    });
    let mainDepthTextureView = mainDepthTexture.createView();


    // 5. Створення Layout'ів та Bind Groups
    updateInfo('Створення груп прив\'язки...');
    // --- Layout'и --- (Визначення BGL як раніше)
    const frameBindGroupLayout = device.createBindGroupLayout({
        label: 'Frame BGL',
        entries: [{
            binding: 0,
            visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
            buffer: {type: 'uniform'}
        }, {binding: 1, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: {type: 'uniform'}},]
    });
    const modelBindGroupLayout = device.createBindGroupLayout({
        label: 'Model BGL',
        entries: [{binding: 0, visibility: GPUShaderStage.VERTEX, buffer: {type: 'uniform'}},]
    });
    const materialBindGroupLayout = device.createBindGroupLayout({
        label: 'Material BGL',
        entries: [{binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {}}, {
            binding: 1,
            visibility: GPUShaderStage.FRAGMENT,
            sampler: {}
        }, {binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: {sampleType: 'depth'}}, {
            binding: 3,
            visibility: GPUShaderStage.FRAGMENT,
            sampler: {type: 'comparison'}
        },]
    });

    // --- Bind Groups --- (Створення BG як раніше)
    const frameBindGroup = device.createBindGroup({
        label: 'Frame BG',
        layout: frameBindGroupLayout,
        entries: [{binding: 0, resource: {buffer: cameraUniformBuffer}}, {
            binding: 1,
            resource: {buffer: lightUniformBuffer}
        },]
    });
    const modelBindGroupPlane = device.createBindGroup({
        label: 'Model BG Plane',
        layout: modelBindGroupLayout,
        entries: [{binding: 0, resource: {buffer: modelUniformBufferPlane}}]
    });
    const modelBindGroupSquare = device.createBindGroup({
        label: 'Model BG Square',
        layout: modelBindGroupLayout,
        entries: [{binding: 0, resource: {buffer: modelUniformBufferSquare}}]
    });
    const materialBindGroup = device.createBindGroup({
        label: 'Material BG',
        layout: materialBindGroupLayout,
        entries: [{binding: 0, resource: diffuseTexture.createView()}, {
            binding: 1,
            resource: diffuseSampler
        }, {binding: 2, resource: shadowDepthTextureView}, {binding: 3, resource: shadowSampler},]
    });


    // 6. Створення Конвеєрів Візуалізації (Pipelines)
    updateInfo('Створення конвеєрів візуалізації...');
    // --- Pipeline Layout'и ---
    const depthPipelineLayout = device.createPipelineLayout({
        label: 'Depth Pipeline Layout',
        bindGroupLayouts: [frameBindGroupLayout, modelBindGroupLayout]
    }); // Groups 0, 1
    const renderPipelineLayout = device.createPipelineLayout({
        label: 'Render Pipeline Layout',
        bindGroupLayouts: [frameBindGroupLayout, modelBindGroupLayout, materialBindGroupLayout]
    }); // Groups 0, 1, 2

    // --- Конвеєр для Проходу Глибини ---
    const depthPipeline = device.createRenderPipeline({
        label: 'Depth Pipeline', layout: depthPipelineLayout,
        vertex: {module: shaderModule, entryPoint: 'vs_depth', buffers: [vertexBufferLayout]},
        fragment: undefined, // Без фрагментного шейдера
        depthStencil: {depthWriteEnabled: true, depthCompare: 'less', format: shadowDepthFormat,},
        primitive: {topology: 'triangle-list', cullMode: 'front',}, // <-- Змінено cullMode на front
    });

    // --- Конвеєр для Основного Проходу Рендерингу ---
    const renderPipeline = device.createRenderPipeline({
        label: 'Main Render Pipeline', layout: renderPipelineLayout,
        vertex: {module: shaderModule, entryPoint: 'vs_main', buffers: [vertexBufferLayout]},
        fragment: {module: shaderModule, entryPoint: 'fs_main', targets: [{format: presentationFormat}]},
        depthStencil: {depthWriteEnabled: true, depthCompare: 'less', format: mainDepthFormat,},
        primitive: {topology: 'triangle-list', cullMode: 'back',}
    });
    updateInfo('Конвеєри створено.');


    // 7. Цикл Рендерингу
    updateInfo('Запуск циклу рендерингу...');

    function frame(time) {
        // --- Анімація Квадрата ---
        const now = time * 0.0005; // Сповільнимо
        mat4.identity(modelMatrixSquare);
        mat4.translate(modelMatrixSquare, modelMatrixSquare, [0, 0.7, 0]); // Вище над площиною
        mat4.rotateY(modelMatrixSquare, modelMatrixSquare, now * 0.8);
        mat4.rotateX(modelMatrixSquare, modelMatrixSquare, Math.sin(now * 1.2) * 0.5);
        mat4.scale(modelMatrixSquare, modelMatrixSquare, [0.6, 0.6, 0.6]); // Трохи більший
        // Записуємо оновлену матрицю в uniform буфер квадрата
        device.queue.writeBuffer(modelUniformBufferSquare, 0, modelMatrixSquare);
        // Нормальна матриця не розраховується і не передається, бо шейдер її не використовує

        // --- Перевірка та оновлення розміру основної текстури глибини ---
        // (Важливо для реальних додатків, тут спрощено)
        if (canvas.width !== mainDepthTexture.width || canvas.height !== mainDepthTexture.height) {
            if (mainDepthTexture) mainDepthTexture.destroy(); // Знищуємо стару текстуру
            mainDepthTexture = device.createTexture({
                label: 'Main Depth Texture',
                size: [canvas.width, canvas.height],
                format: mainDepthFormat,
                usage: GPUTextureUsage.RENDER_ATTACHMENT
            });
            mainDepthTextureView = mainDepthTexture.createView();
            console.log('Перестворено основну текстуру глибини');
            // Також треба оновити аспект камери і матрицю проєкції
            camera.aspect = canvas.width / canvas.height;
            mat4.perspective(camera.projMatrix, camera.fov, camera.aspect, camera.near, camera.far);
            mat4.multiply(camera.viewProjMatrix, camera.projMatrix, camera.viewMatrix);
            device.queue.writeBuffer(cameraUniformBuffer, 0, camera.viewProjMatrix);
        }


        // --- Отримання текстури Canvas ---
        const canvasTextureView = context.getCurrentTexture().createView();

        // --- Створення Кодувальника Команд ---
        const commandEncoder = device.createCommandEncoder({label: 'Shadow Mapping Frame Encoder'});

        // === 1. Прохід Глибини ===
        {
            const depthPassDescriptor = {
                label: 'Shadow Depth Render Pass', colorAttachments: [],
                depthStencilAttachment: {
                    view: shadowDepthTextureView,
                    depthClearValue: 1.0,
                    depthLoadOp: 'clear',
                    depthStoreOp: 'store',
                }
            };
            const passEncoder = commandEncoder.beginRenderPass(depthPassDescriptor);
            passEncoder.setPipeline(depthPipeline);
            passEncoder.setBindGroup(0, frameBindGroup); // Група 0: Камера(не використовується тут), Світло

            // Площина
            passEncoder.setVertexBuffer(0, planeVertexBuffer);
            passEncoder.setIndexBuffer(planeIndexBuffer, 'uint32');
            passEncoder.setBindGroup(1, modelBindGroupPlane); // Група 1: Матриця моделі
            passEncoder.drawIndexed(planeIndices.length);
            // Квадрат
            passEncoder.setVertexBuffer(0, squareVertexBuffer);
            passEncoder.setIndexBuffer(squareIndexBuffer, 'uint32');
            passEncoder.setBindGroup(1, modelBindGroupSquare); // Група 1: Матриця моделі
            passEncoder.drawIndexed(squareIndices.length);

            passEncoder.end();
        }

        // === 2. Основний Прохід ===
        {
            const renderPassDescriptor = {
                label: 'Main Render Pass',
                colorAttachments: [{
                    view: canvasTextureView,
                    loadOp: 'clear',
                    clearValue: {r: 0.1, g: 0.1, b: 0.15, a: 1.0},
                    storeOp: 'store',
                }],
                depthStencilAttachment: {
                    view: mainDepthTextureView,
                    depthClearValue: 1.0,
                    depthLoadOp: 'clear',
                    depthStoreOp: 'store',
                }
            };
            const passEncoder = commandEncoder.beginRenderPass(renderPassDescriptor);
            passEncoder.setPipeline(renderPipeline);
            passEncoder.setBindGroup(0, frameBindGroup);   // Група 0: Камера, Світло
            passEncoder.setBindGroup(2, materialBindGroup); // Група 2: Текстури, Семплери, Карта тіней

            // Площина
            passEncoder.setVertexBuffer(0, planeVertexBuffer);
            passEncoder.setIndexBuffer(planeIndexBuffer, 'uint32');
            passEncoder.setBindGroup(1, modelBindGroupPlane); // Група 1: Матриця моделі
            passEncoder.drawIndexed(planeIndices.length);
            // Квадрат
            passEncoder.setVertexBuffer(0, squareVertexBuffer);
            passEncoder.setIndexBuffer(squareIndexBuffer, 'uint32');
            passEncoder.setBindGroup(1, modelBindGroupSquare); // Група 1: Матриця моделі
            passEncoder.drawIndexed(squareIndices.length);

            passEncoder.end();
        }

        device.queue.submit([commandEncoder.finish()]);
        updateInfo(`Кадр. Час: ${time.toFixed(0)}ms`);
        requestAnimationFrame(frame);
    }

    // Запуск
    requestAnimationFrame(frame);
}

// Запуск основної функції
main().catch(err => {
    console.error(err);
    displayError(err.message, err);
});
