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
    // 1. Отримання доступу до GPU та налаштування Canvas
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
    context.configure({
        device: device,
        format: presentationFormat,
        alphaMode: 'opaque'
    });

    // --- НОВЕ: Логіка Анімації та Оновлення Матриці ---
    // --------------------------------------------------
    // Використовуємо glMatrix для зручності
    const {mat4, vec3} = glMatrix; // Деструктуризація для зручного доступу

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

    // --- Створення Текстури та Семплера на GPU ---
    // (Без змін)
    const texture = device.createTexture({
        label: 'Текстура квадрата',
        size: [imageBitmap.width, imageBitmap.height],
        format: presentationFormat,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    device.queue.copyExternalImageToTexture(
        {source: imageBitmap}, {texture: texture}, [imageBitmap.width, imageBitmap.height]
    );
    const sampler = device.createSampler({
        label: 'Семплер', magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat',
    });

    // 2. Завантаження та компіляція WGSL Шейдерів
    // (Без змін, завантажить оновлений shader.wgsl)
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

    const shaderModule = device.createShaderModule({
        label: 'Шейдер квадрата з трансформаціями',
        code: shaderCode
    });

    // --- Створення Буфера Вершин (Vertex Buffer) ---
    // (Без змін)
    const verticesData = new Float32Array([
        //   X,    Y,     U,   V
        -0.5, 0.5, 0.0, 0.0, -0.5, -0.5, 0.0, 1.0, 0.5, 0.5, 1.0, 0.0,
        -0.5, -0.5, 0.0, 1.0, 0.5, -0.5, 1.0, 1.0, 0.5, 0.5, 1.0, 0.0,
    ]);
    const vertexBuffer = device.createBuffer({
        label: 'Буфер вершин (Pos + UV)', size: verticesData.byteLength,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(vertexBuffer, 0, verticesData);
    const vertexBufferLayout = {
        arrayStride: 4 * 4, attributes: [
            {shaderLocation: 0, offset: 0, format: 'float32x2'}, // Pos
            {shaderLocation: 1, offset: 2 * 4, format: 'float32x2'}  // UV
        ]
    };

    // --- НОВЕ: Створення Uniform Буфера для Матриці ---
    // -------------------------------------------------
    const matrixSize = 4 * 4 * Float32Array.BYTES_PER_ELEMENT; // 4x4 матриця з float32 = 64 байти
    const matrixUniformBuffer = device.createBuffer({
        label: 'Uniform буфер для матриці трансформації',
        size: matrixSize,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    // Початкове значення матриці (одинична матриця)
    const modelMatrix = mat4.create(); // З бібліотеки gl-matrix
    device.queue.writeBuffer(matrixUniformBuffer, 0, modelMatrix); // Записуємо початкове значення


    // --- ОНОВЛЕНО: Створення Bind Group Layout та Bind Group ---
    // ---------------------------------------------------------
    // Додаємо запис для uniform буфера матриці (@binding(2))

    const bindGroupLayout = device.createBindGroupLayout({
        label: 'Layout групи прив\'язки (Tex/Sampler/Matrix)',
        entries: [
            {binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {}},
            {binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {}},
            { // НОВИЙ ЗАПИС для матриці
                binding: 2, // Відповідає @binding(2) в WGSL
                visibility: GPUShaderStage.VERTEX, // Матриця потрібна тільки у вершинному шейдері
                buffer: {type: 'uniform'}
            }
        ]
    });

    // Створюємо Bind Group, додаючи прив'язку для буфера матриці
    const bindGroup = device.createBindGroup({
        label: 'Група прив\'язки (Tex/Sampler/Matrix)',
        layout: bindGroupLayout,
        entries: [
            {binding: 0, resource: texture.createView()},
            {binding: 1, resource: sampler},
            { // НОВИЙ ЗАПИС
                binding: 2,
                resource: {buffer: matrixUniformBuffer}
            }
        ]
    });

    // --- Створення Pipeline Layout ---
    // (Структура та сама, використовує оновлений bindGroupLayout)
    const pipelineLayout = device.createPipelineLayout({
        label: 'Layout конвеєра з трансформаціями',
        bindGroupLayouts: [bindGroupLayout]
    });


    // 3. Створення Конвеєра Візуалізації (Render Pipeline)
    // ----------------------------------------------------
    // (Без змін, використовує оновлений pipelineLayout та vertexBufferLayout)

    const pipeline = device.createRenderPipeline({
        label: 'Конвеєр з трансформаціями',
        layout: pipelineLayout,
        vertex: {
            module: shaderModule,
            entryPoint: 'vs_main',
            buffers: [vertexBufferLayout]
        },
        fragment: {
            module: shaderModule,
            entryPoint: 'fs_main',
            targets: [{format: presentationFormat}]
        },
        primitive: {topology: 'triangle-list'}
    });

    // 4. Цикл Рендерингу (Малювання Кадру) - Тепер Анімований!
    // -------------------------------------------------------
    function frame(time) { // time - передається автоматично requestAnimationFrame
        // --- Розрахунок Матриці Трансформації ---
        const now = time * 0.001; // Переводимо час в секунди
        const rotationSpeed = 1.0; // Радіан за секунду
        const scaleFactor = 0.7 + Math.sin(now * 1.5) * 0.2; // Пульсуючий масштаб

        const modelMatrix = mat4.create(); // Починаємо з одиничної матриці
        // 1. Масштабування
        mat4.scale(modelMatrix, modelMatrix, vec3.fromValues(scaleFactor, scaleFactor, 1.0));
        // 2. Обертання навколо осі Z
        mat4.rotateZ(modelMatrix, modelMatrix, now * rotationSpeed);
        // 3. Переміщення (приклад: невелике коло)
        mat4.translate(modelMatrix, modelMatrix, vec3.fromValues(Math.sin(now) * 0.2, Math.cos(now) * 0.2, 0.0));

        // --- Оновлення Uniform Буфера Матриці ---
        // Копіюємо розраховану матрицю (modelMatrix) в GPU буфер
        // Важливо робити це *кожного кадру* перед малюванням
        device.queue.writeBuffer(matrixUniformBuffer, 0, modelMatrix);


        // --- Процес Рендерингу (як раніше, але всередині циклу) ---
        let canvasTexture;
        try {
            canvasTexture = context.getCurrentTexture();
        } catch (err) {
            console.warn("Не вдалося отримати поточну текстуру Canvas:", err);
            requestAnimationFrame(frame); // Пробуємо наступний кадр
            return;
        }
        const textureView = canvasTexture.createView();
        const commandEncoder = device.createCommandEncoder({label: 'Кодувальник команд анімації'});
        const renderPassDescriptor = {
            label: 'Прохід рендерингу анімованого квадрата',
            colorAttachments: [{
                view: textureView,
                loadOp: 'clear',
                clearValue: {r: 0.1, g: 0.1, b: 0.1, a: 1.0},
                storeOp: 'store'
            }],
        };
        const passEncoder = commandEncoder.beginRenderPass(renderPassDescriptor);
        passEncoder.setPipeline(pipeline);
        passEncoder.setVertexBuffer(0, vertexBuffer); // Встановлюємо буфер вершин
        passEncoder.setBindGroup(0, bindGroup); // Встановлюємо групу з текстурою, семплером ТА матрицею
        passEncoder.draw(6, 1, 0, 0); // Малюємо квадрат (6 вершин)
        passEncoder.end();
        const commandBuffer = commandEncoder.finish();
        device.queue.submit([commandBuffer]);

        // --- Запит Наступного Кадру Анімації ---
        requestAnimationFrame(frame);
    }

    // Запускаємо цикл анімації
    requestAnimationFrame(frame);
}

// Запускаємо основну асинхронну функцію
main().catch(err => {
    displayError(err.message);
});
