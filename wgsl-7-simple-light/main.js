// --- Функція для відображення помилок ---
function displayError(message) {
    const errorDiv = document.getElementById('error-message');
    if (errorDiv) {
        errorDiv.textContent = `Помилка WebGPU: ${message}. Переконайтесь, що ваш браузер оновлено, WebGPU увімкнено, ви запускаєте код через локальний веб-сервер та бібліотека gl-matrix підключена. Також перевірте наявність файлу зображення.`;
        errorDiv.style.display = 'block';
    }
    console.error(message);
}

// --- Основна Асинхронна Функція ---
async function main() {
    // 1. Ініціалізація WebGPU
    // (Без змін)
    if (!navigator.gpu) {
        throw new Error("WebGPU не підтримується.");
    }
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
        throw new Error("Не вдалося отримати адаптер.");
    }
    const device = await adapter.requestDevice();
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

    // --- Логіка Анімації Матриці ---
    // (Без змін)
    const {mat4, vec3} = glMatrix;

    // --- Завантаження Зображення ---
    // (Без змін)
    let imageBitmap;
    try {
        const imageUrl = 'texture.png'; // !!! Замініть на ваш файл !!!
        const response = await fetch(imageUrl);
        if (!response.ok) {
            throw new Error(`Не вдалося завантажити зображення '${imageUrl}': ${response.statusText}`);
        }
        const imageBlob = await response.blob();
        imageBitmap = await createImageBitmap(imageBlob);
    } catch (err) {
        throw new Error(`Помилка обробки зображення: ${err.message}`);
    }

    // --- Створення Текстури та Семплера ---
    // (Без змін)
    const texture = device.createTexture({
        label: 'Текстура',
        size: [imageBitmap.width, imageBitmap.height],
        format: presentationFormat,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
    });
    device.queue.copyExternalImageToTexture({source: imageBitmap}, {texture: texture}, [imageBitmap.width, imageBitmap.height]);
    const sampler = device.createSampler({label: 'Семплер', magFilter: 'linear', minFilter: 'linear'});

    // 2. Завантаження та компіляція WGSL Шейдерів
    // (Без змін)
    let shaderCode;
    try {
        const response = await fetch('shader.wgsl');
        if (!response.ok) {
            throw new Error(`HTTP помилка! статус: ${response.status}`);
        }
        shaderCode = await response.text();
    } catch (err) {
        throw new Error(`Помилка завантаження шейдера: ${err.message}`);
    }
    const shaderModule = device.createShaderModule({label: 'Шейдер з освітленням', code: shaderCode});

    // --- ОНОВЛЕНО: Створення Буфера Вершин (з Нормалями) ---
    // -------------------------------------------------------
    // Тепер кожна вершина: X, Y, U, V, NX, NY, NZ
    // Для плоского квадрата, що дивиться в позитивному напрямку Z, нормаль (0, 0, 1)
    const verticesData = new Float32Array([
        //   X,    Y,     U,   V,    NX,  NY,  NZ   (Трикутник 1)
        -0.5, 0.5, 0.0, 0.0, 0.0, 0.0, 1.0, // Ліва верхня
        -0.5, -0.5, 0.0, 1.0, 0.0, 0.0, 1.0, // Ліва нижня
        0.5, 0.5, 1.0, 0.0, 0.0, 0.0, 1.0, // Права верхня
        //   X,    Y,     U,   V,    NX,  NY,  NZ   (Трикутник 2)
        -0.5, -0.5, 0.0, 1.0, 0.0, 0.0, 1.0, // Ліва нижня
        0.5, -0.5, 1.0, 1.0, 0.0, 0.0, 1.0, // Права нижня
        0.5, 0.5, 1.0, 0.0, 0.0, 0.0, 1.0, // Права верхня
    ]);
    const vertexBuffer = device.createBuffer({
        label: 'Буфер вершин (Pos + UV + Normal)', size: verticesData.byteLength,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(vertexBuffer, 0, verticesData);

    // Оновлюємо опис структури буфера вершин
    const vertexBufferLayout = {
        // Крок: (2 Pos + 2 UV + 3 Normal) * 4 байти/float = 7 * 4 = 28 байт
        arrayStride: (2 + 2 + 3) * Float32Array.BYTES_PER_ELEMENT,
        attributes: [
            {shaderLocation: 0, offset: 0, format: 'float32x2'},         // Position
            {shaderLocation: 1, offset: 2 * 4, format: 'float32x2'},     // UV
            {shaderLocation: 2, offset: (2 + 2) * 4, format: 'float32x3'} // Normal (НОВЕ)
        ]
    };

    // --- Створення Uniform Буфера для Матриці ---
    // (Без змін)
    const matrixSize = 4 * 4 * Float32Array.BYTES_PER_ELEMENT; // 64 байти
    const matrixUniformBuffer = device.createBuffer({
        label: 'Uniform буфер для матриці', size: matrixSize,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    // --- НОВЕ: Створення Uniform Буфера для Світла ---
    // ------------------------------------------------
    // Вирівнювання: WGSL vec3f в uniform буферах часто потребує 16 байт (як vec4f).
    // Тому в JS масиві використовуємо 4 компоненти, хоча в WGSL struct може бути vec3f.
    const lightData = new Float32Array([
        // Direction (vec3f, але вирівняно до 16 байт)
        0.5, 0.5, -1.0, 1.0, // Напрямок ДО світла (приблизно зверху-справа), W ігнорується
        // Color (vec3f, але вирівняно до 16 байт)
        1.0, 1.0, 1.0, 1.0, // Білий колір світла, W ігнорується
    ]);
    // Нормалізуємо напрямок світла перед записом в буфер
    const lightDirection = vec3.fromValues(lightData[0], lightData[1], lightData[2]);
    vec3.normalize(lightDirection, lightDirection);
    lightData[0] = lightDirection[0];
    lightData[1] = lightDirection[1];
    lightData[2] = lightDirection[2];

    const lightUniformBuffer = device.createBuffer({
        label: 'Uniform буфер для світла',
        // Розмір: 2 * vec4f = 2 * 4 * 4 = 32 байти
        size: lightData.byteLength,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(lightUniformBuffer, 0, lightData); // Записуємо дані світла


    // --- ОНОВЛЕНО: Створення Bind Group Layout та Bind Group ---
    // ---------------------------------------------------------
    // Додаємо запис для uniform буфера світла (@binding(3))

    const bindGroupLayout = device.createBindGroupLayout({
        label: 'Layout групи прив\'язки (Tex/Sampler/Matrix/Light)',
        entries: [
            {binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {}}, // Текстура
            {binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {}}, // Семплер
            {binding: 2, visibility: GPUShaderStage.VERTEX, buffer: {type: 'uniform'}}, // Матриця
            { // НОВИЙ ЗАПИС для світла
                binding: 3, // Відповідає @binding(3) в WGSL
                visibility: GPUShaderStage.FRAGMENT, // Параметри світла потрібні у фрагментному шейдері
                buffer: {type: 'uniform'}
            }
        ]
    });

    // Створюємо Bind Group, додаючи прив'язку для буфера світла
    const bindGroup = device.createBindGroup({
        label: 'Група прив\'язки (Tex/Sampler/Matrix/Light)',
        layout: bindGroupLayout,
        entries: [
            {binding: 0, resource: texture.createView()},
            {binding: 1, resource: sampler},
            {binding: 2, resource: {buffer: matrixUniformBuffer}},
            {binding: 3, resource: {buffer: lightUniformBuffer}} // НОВЕ
        ]
    });

    // --- Створення Pipeline Layout ---
    // (Використовує оновлений bindGroupLayout)
    const pipelineLayout = device.createPipelineLayout({
        label: 'Layout конвеєра з освітленням',
        bindGroupLayouts: [bindGroupLayout]
    });


    // 3. Створення Конвеєра Візуалізації (Render Pipeline)
    // ----------------------------------------------------
    // Використовуємо оновлений vertexBufferLayout

    const pipeline = device.createRenderPipeline({
        label: 'Конвеєр з освітленням',
        layout: pipelineLayout,
        vertex: {
            module: shaderModule,
            entryPoint: 'vs_main',
            buffers: [vertexBufferLayout] // Передаємо оновлений layout буфера вершин
        },
        fragment: {
            module: shaderModule,
            entryPoint: 'fs_main',
            targets: [{format: presentationFormat}]
        },
        primitive: {topology: 'triangle-list'}
    });

    // 4. Цикл Рендерингу (Анімований)
    // -------------------------------
    function frame(time) {
        // --- Розрахунок Матриці Трансформації ---
        // (Без змін)
        const now = time * 0.001;
        const rotationSpeed = 1.0;
        const scaleFactor = 0.7 + Math.sin(now * 1.5) * 0.2;
        const modelMatrix = mat4.create();
        mat4.scale(modelMatrix, modelMatrix, vec3.fromValues(scaleFactor, scaleFactor, 1.0));
        mat4.rotateZ(modelMatrix, modelMatrix, now * rotationSpeed);
        mat4.translate(modelMatrix, modelMatrix, vec3.fromValues(Math.sin(now) * 0.2, Math.cos(now) * 0.2, 0.0));

        // --- Оновлення Uniform Буфера Матриці ---
        // (Без змін)
        device.queue.writeBuffer(matrixUniformBuffer, 0, modelMatrix);
        // Буфер світла не оновлюємо - світло статичне в цьому прикладі

        // --- Процес Рендерингу ---
        // (Без змін у логіці рендерингу, але тепер використовується новий конвеєр/дані)
        let canvasTexture;
        try {
            canvasTexture = context.getCurrentTexture();
        } catch (err) {
            console.warn("Не вдалося отримати текстуру Canvas:", err);
            requestAnimationFrame(frame);
            return;
        }
        const textureView = canvasTexture.createView();
        const commandEncoder = device.createCommandEncoder({label: 'Кодувальник команд освітлення'});
        const renderPassDescriptor = {
            label: 'Прохід рендерингу з освітленням',
            colorAttachments: [{
                view: textureView, loadOp: 'clear', clearValue: {r: 0.05, g: 0.05, b: 0.1, a: 1.0}, storeOp: 'store'
            }],
        };
        const passEncoder = commandEncoder.beginRenderPass(renderPassDescriptor);
        passEncoder.setPipeline(pipeline);
        passEncoder.setVertexBuffer(0, vertexBuffer); // Встановлюємо буфер вершин (з нормалями)
        passEncoder.setBindGroup(0, bindGroup); // Встановлюємо групу з Tex/Sampler/Matrix/Light
        passEncoder.draw(6, 1, 0, 0); // Малюємо 6 вершин
        passEncoder.end();
        const commandBuffer = commandEncoder.finish();
        device.queue.submit([commandBuffer]);

        // --- Запит Наступного Кадру ---
        requestAnimationFrame(frame);
    }

    // Запускаємо цикл анімації
    requestAnimationFrame(frame);
}

// Запускаємо основну функцію
main().catch(err => {
    displayError(err.message);
});
