// --- Функція для відображення помилок ---
function displayError(message) {
    const errorDiv = document.getElementById('error-message');
    if (errorDiv) {
        errorDiv.textContent = `Помилка WebGPU: ${message}. Переконайтесь, що ваш браузер оновлено, WebGPU увімкнено, та ви запускаєте код через локальний веб-сервер. Також перевірте наявність файлу зображення (напр. texture.png) у папці.`;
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
        alphaMode: 'opaque' // Або 'premultiplied', якщо текстура має прозорість
    });

    // --- НОВЕ: Завантаження Зображення ---
    // ------------------------------------
    let imageBitmap;
    try {
        // !!! ВАЖЛИВО: Замініть 'texture.png' на ім'я вашого файлу зображення !!!
        const imageUrl = 'texture.png';
        const response = await fetch(imageUrl);
        if (!response.ok) {
            throw new Error(`Не вдалося завантажити зображення '${imageUrl}': ${response.statusText}`);
        }
        const imageBlob = await response.blob();
        imageBitmap = await createImageBitmap(imageBlob);
    } catch (err) {
        throw new Error(`Помилка обробки зображення: ${err.message}`);
    }

    // --- НОВЕ: Створення Текстури та Семплера на GPU ---
    // ---------------------------------------------------

    // Створення Текстури
    const texture = device.createTexture({
        label: 'Текстура квадрата',
        size: [imageBitmap.width, imageBitmap.height], // Розмір з завантаженого зображення
        format: presentationFormat, // Часто використовують 'rgba8unorm', але presentationFormat теж підійде для простих випадків
        usage: GPUTextureUsage.TEXTURE_BINDING | // Буде використовуватися в bind group
            GPUTextureUsage.COPY_DST |        // Будемо копіювати дані В неї
            GPUTextureUsage.RENDER_ATTACHMENT, // Потрібно для копіювання з ImageBitmap
    });

    // Копіювання даних з ImageBitmap в GPUTexture
    device.queue.copyExternalImageToTexture(
        {source: imageBitmap},         // Джерело
        {texture: texture},            // Призначення
        [imageBitmap.width, imageBitmap.height] // Розмір копіювання
    );

    // Створення Семплера
    const sampler = device.createSampler({
        label: 'Семплер для текстури',
        magFilter: 'linear', // Фільтрація при збільшенні текстури
        minFilter: 'linear', // Фільтрація при зменшенні текстури
        // addressModeU/V/W: 'clamp-to-edge', 'repeat', 'mirror-repeat'
        addressModeU: 'repeat',
        addressModeV: 'repeat',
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
        label: 'Шейдер текстурованого квадрата',
        code: shaderCode
    });

    // --- НОВЕ: Створення Буфера Вершин (Vertex Buffer) ---
    // ----------------------------------------------------
    // Тепер визначаємо дані вершин (позиція + текстурні координати) тут, в JS.
    // Квадрат з двох трикутників (6 вершин).
    // Кожна вершина: X, Y, U, V (позиція + тек. координати)
    // U, V зазвичай від 0.0 до 1.0. (0,0) - лівий верхній кут текстури.
    const verticesData = new Float32Array([
        //   X,    Y,     U,   V   (Трикутник 1)
        -0.5, 0.5, 0.0, 0.0, // Ліва верхня вершина квадрата -> Лівий верхній кут текстури
        -0.5, -0.5, 0.0, 1.0, // Ліва нижня вершина квадрата  -> Лівий нижній кут текстури
        0.5, 0.5, 1.0, 0.0, // Права верхня вершина квадрата -> Правий верхній кут текстури
        //   X,    Y,     U,   V   (Трикутник 2)
        -0.5, -0.5, 0.0, 1.0, // Ліва нижня вершина квадрата  -> Лівий нижній кут текстури (повтор)
        0.5, -0.5, 1.0, 1.0, // Права нижня вершина квадрата  -> Правий нижній кут текстури
        0.5, 0.5, 1.0, 0.0, // Права верхня вершина квадрата -> Правий верхній кут текстури (повтор)
    ]);

    // Створюємо буфер на GPU для зберігання даних вершин
    const vertexBuffer = device.createBuffer({
        label: 'Буфер вершин для квадрата (Pos + UV)',
        size: verticesData.byteLength, // Розмір буфера в байтах
        // Usage:
        // VERTEX - буде використовуватися як джерело даних для вершинного шейдера
        // COPY_DST - будемо копіювати дані В цей буфер з CPU
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });

    // Записуємо дані вершин у створений GPU буфер
    device.queue.writeBuffer(vertexBuffer, 0, verticesData);

    // Описуємо структуру даних в буфері вершин для конвеєра
    const vertexBufferLayout = {
        arrayStride: 4 * 4, // Крок між вершинами в байтах (2 float для Pos + 2 float для UV = 4 * 4 байти)
        attributes: [
            { // Позиція
                shaderLocation: 0, // Відповідає @location(0) в WGSL (для позиції)
                offset: 0,         // Починається з початку даних вершини
                format: 'float32x2'// Формат: два 32-бітних float (x, y)
            },
            { // Текстурні координати (UV)
                shaderLocation: 1, // Відповідає @location(1) в WGSL (для tex_coord)
                offset: 2 * 4,     // Зміщення від початку даних вершини (після 2 float позиції)
                format: 'float32x2'// Формат: два 32-бітних float (u, v)
            }
        ]
    };


    // --- ОНОВЛЕНО: Створення Bind Group Layout та Bind Group ---
    // ---------------------------------------------------------
    // Тепер описуємо прив'язки для Текстури та Семплера

    const bindGroupLayout = device.createBindGroupLayout({
        label: 'Layout групи прив\'язки для Текстури/Семплера',
        entries: [
            { // Текстура
                binding: 0, // Відповідає @binding(0) в WGSL
                visibility: GPUShaderStage.FRAGMENT,
                texture: {} // Вказуємо, що це текстура (тип семплювання визначається в шейдері)
            },
            { // Семплер
                binding: 1, // Відповідає @binding(1) в WGSL
                visibility: GPUShaderStage.FRAGMENT,
                sampler: {} // Вказуємо, що це семплер (тип 'filtering' чи 'non-filtering')
            }
        ]
    });

    // Створюємо Bind Group, зв'язуючи конкретні текстуру (view) та семплер
    const bindGroup = device.createBindGroup({
        label: 'Група прив\'язки для Текстури/Семплера',
        layout: bindGroupLayout,
        entries: [
            {
                binding: 0,
                resource: texture.createView() // Для доступу до текстури потрібен її 'view'
            },
            {
                binding: 1,
                resource: sampler // Прив'язуємо створений семплер
            }
        ]
    });

    // --- Створення Pipeline Layout ---
    // (Структура та сама, але bindGroupLayout тепер інший)
    const pipelineLayout = device.createPipelineLayout({
        label: 'Layout конвеєра для текстурованого квадрата',
        bindGroupLayouts: [bindGroupLayout]
    });


    // 3. Створення Конвеєра Візуалізації (Render Pipeline)
    // ----------------------------------------------------
    // Додаємо опис буфера вершин (vertexBufferLayout)

    const pipeline = device.createRenderPipeline({
        label: 'Конвеєр для текстурованого квадрата',
        layout: pipelineLayout, // Використовуємо оновлений layout

        // Вершинний етап
        vertex: {
            module: shaderModule,
            entryPoint: 'vs_main',
            // --- НОВЕ: Вказуємо, як читати дані з буфера вершин ---
            buffers: [vertexBufferLayout]
        },

        // Фрагментний етап
        fragment: {
            module: shaderModule,
            entryPoint: 'fs_main',
            targets: [{
                format: presentationFormat
            }]
        },

        primitive: {
            topology: 'triangle-list',
        }
    });

    // 4. Цикл Рендерингу (Малювання Кадру)
    // --------------------------------------
    function frame() {
        let canvasTexture;
        try {
            canvasTexture = context.getCurrentTexture();
        } catch (err) {
            console.warn("Не вдалося отримати поточну текстуру Canvas:", err);
            return;
        }
        const textureView = canvasTexture.createView();
        const commandEncoder = device.createCommandEncoder({label: 'Кодувальник команд'});
        const renderPassDescriptor = {
            label: 'Прохід рендерингу текстурованого квадрата',
            colorAttachments: [{
                view: textureView,
                loadOp: 'clear',
                clearValue: {r: 0.1, g: 0.1, b: 0.1, a: 1.0}, // Трохи сірий фон
                storeOp: 'store'
            }],
        };
        const passEncoder = commandEncoder.beginRenderPass(renderPassDescriptor);

        // Встановлюємо конвеєр
        passEncoder.setPipeline(pipeline);

        // --- НОВЕ: Встановлюємо Буфер Вершин ---
        // Параметри: індекс слоту (0), буфер, зміщення (0), розмір (не обов'язково)
        passEncoder.setVertexBuffer(0, vertexBuffer);

        // Встановлюємо Bind Group (для текстури та семплера)
        passEncoder.setBindGroup(0, bindGroup);

        // Команда Малювання!
        // Малюємо 6 вершин з буфера
        passEncoder.draw(6, 1, 0, 0);

        // Завершуємо прохід рендерингу
        passEncoder.end();
        const commandBuffer = commandEncoder.finish();
        device.queue.submit([commandBuffer]);

        // Зазвичай тут був би requestAnimationFrame(frame) для анімації
        console.log("Текстурований квадрат намальовано!");
    }

    // Запускаємо малювання першого кадру
    frame();
}

// Запускаємо основну асинхронну функцію
main().catch(err => {
    displayError(err.message);
});
