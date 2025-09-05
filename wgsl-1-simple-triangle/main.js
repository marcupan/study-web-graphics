// --- Функція для відображення помилок ---
function displayError(message) {
    const errorDiv = document.getElementById('error-message');
    if (errorDiv) {
        errorDiv.textContent = `Помилка WebGPU: ${message}. Переконайтесь, що ваш браузер оновлено, WebGPU увімкнено, та ви запускаєте код через локальний веб-сервер.`;
        errorDiv.style.display = 'block';
    }
    console.error(message); // Також виводимо в консоль
}

// --- Основна Асинхронна Функція ---
async function main() {
    // 1. Отримання доступу до GPU та налаштування Canvas
    // ----------------------------------------------------

    // Перевіряємо, чи підтримується WebGPU в браузері
    if (!navigator.gpu) {
        throw new Error("WebGPU не підтримується в цьому браузері.");
    }

    // Запитуємо GPU адаптер (фізичний або віртуальний GPU)
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
        throw new Error("Не вдалося отримати GPU адаптер.");
    }

    // Запитуємо логічний пристрій GPU (інтерфейс для роботи з GPU)
    const device = await adapter.requestDevice();
    if (!device) {
        throw new Error("Не вдалося отримати логічний пристрій GPU.");
    }

    // Отримуємо елемент Canvas з HTML
    const canvas = document.getElementById('webgpu-canvas');
    if (!canvas) {
        throw new Error("Не знайдено Canvas елемент.");
    }

    // Отримуємо контекст WebGPU для Canvas
    const context = canvas.getContext('webgpu');
    if (!context) {
        throw new Error("Не вдалося отримати WebGPU контекст для Canvas.");
    }

    // Дізнаємося бажаний формат текстури для Canvas (залежить від ОС та налаштувань)
    const presentationFormat = navigator.gpu.getPreferredCanvasFormat();

    // Конфігуруємо контекст Canvas для роботи з нашим GPU пристроєм та форматом
    context.configure({
        device: device,
        format: presentationFormat,
        alphaMode: 'opaque' // 'opaque' (без прозорості) чи 'premultiplied'
    });


    // 2. Завантаження та компіляція WGSL Шейдерів
    // --------------------------------------------

    // Асинхронно завантажуємо код шейдера з файлу shader.wgsl
    let shaderCode;
    try {
        const response = await fetch('shader.wgsl');
        if (!response.ok) {
            throw new Error(`Не вдалося завантажити shader.wgsl: ${response.statusText}`);
        }
        shaderCode = await response.text();
    } catch (err) {
        throw new Error(`Помилка завантаження шейдера: ${err.message}`);
    }

    // Створюємо шейдерний модуль з завантаженого коду
    const shaderModule = device.createShaderModule({
        label: 'Простий шейдер трикутника (з файлу)', // Назва для дебагінгу
        code: shaderCode
    });

    // 3. Створення Конвеєра Візуалізації (Render Pipeline)
    // ----------------------------------------------------
    // Конвеєр визначає, як саме GPU буде малювати: які шейдери використовувати,
    // як інтерпретувати дані вершин, як змішувати кольори тощо.

    const pipeline = device.createRenderPipeline({
        label: 'Простий конвеєр візуалізації',
        layout: 'auto', // Автоматичне визначення layout'у (добре для простих випадків)

        // Вершинний етап
        vertex: {
            module: shaderModule,      // Використовуємо наш скомпільований шейдер
            entryPoint: 'vs_main',    // Назва функції вершинного шейдера
            // buffers: [] // Не використовуємо буфери вершин в цьому прикладі
        },

        // Фрагментний етап
        fragment: {
            module: shaderModule,      // Той самий модуль, де й фрагментний шейдер
            entryPoint: 'fs_main',    // Назва функції фрагментного шейдера
            targets: [{               // Описуємо куди (в які текстури) будемо малювати
                format: presentationFormat // Формат відповідає формату Canvas
            }]
        },

        // Як малювати примітиви (тут - трикутники)
        primitive: {
            topology: 'triangle-list', // Малювати список незалежних трикутників
            // cullMode: 'back', // 'none', 'front', 'back' - відсікання невидимих граней
            // frontFace: 'ccw' // 'ccw' або 'cw' - порядок обходу вершин для визначення лицьової грані
        }
        // Тут також можна налаштувати depth/stencil тест, multi-sampling, blending...
    });

    // 4. Цикл Рендерингу (Малювання Кадру)
    // --------------------------------------
    function frame() {
        // В цьому простому прикладі малюємо лише один раз,
        // але в реальних додатках ця функція викликалася б постійно (requestAnimationFrame)

        // Отримуємо поточну текстуру з Canvas, в яку будемо малювати
        // Важливо робити це всередині функції frame, бо текстура може змінюватися
        let canvasTexture;
        try {
            canvasTexture = context.getCurrentTexture();
        } catch (err) {
            // Обробка помилки "Context lost" (наприклад, при зміні розміру вікна або переході в іншу вкладку)
            console.warn("Не вдалося отримати поточну текстуру Canvas (можливо, контекст втрачено):", err);
            // Можна спробувати переналаштувати контекст або зупинити рендеринг
            // requestAnimationFrame(frame); // Можливо, пропустити цей кадр
            return; // Або просто вийти з функції frame
        }

        // Створюємо "вид" (view) на цю текстуру. Це те, куди безпосередньо піде малювання.
        const textureView = canvasTexture.createView();

        // Створюємо кодувальник команд - об'єкт для запису команд для GPU
        const commandEncoder = device.createCommandEncoder({
            label: 'Кодувальник команд для малювання трикутника'
        });

        // Починаємо "прохід рендерингу" (Render Pass)
        // Це група команд, пов'язаних з малюванням в певні текстури (attachments)
        const renderPassDescriptor = {
            label: 'Прохід рендерингу на Canvas',
            // Вказуємо, куди малювати колір
            colorAttachments: [{
                view: textureView,       // Малюємо в текстуру нашого Canvas
                // loadOp/storeOp вказують, що робити з текстурою до/після проходу
                loadOp: 'clear',        // 'clear' - очистити перед малюванням, 'load' - завантажити попередній вміст
                clearValue: {r: 0.0, g: 0.0, b: 0.0, a: 1.0}, // Колір для очищення (чорний)
                storeOp: 'store'         // 'store' - зберегти результат, 'discard' - відкинути
            }],
            // Можна також налаштувати depthStencilAttachment для тесту глибини
        };
        const passEncoder = commandEncoder.beginRenderPass(renderPassDescriptor);

        // Встановлюємо конвеєр, який буде використовуватися для малювання
        passEncoder.setPipeline(pipeline);

        // Команда Малювання!
        // Малюємо 1 трикутник (3 вершини), 1 екземпляр (instance)
        // 0, 0 - індекси першої вершини та першого екземпляра (для більш складних випадків)
        passEncoder.draw(3, 1, 0, 0);

        // Завершуємо прохід рендерингу
        passEncoder.end();

        // Завершуємо запис команд і отримуємо буфер команд
        const commandBuffer = commandEncoder.finish();

        // Відправляємо буфер команд на виконання в чергу GPU
        device.queue.submit([commandBuffer]);

        // В реальному додатку тут був би requestAnimationFrame(frame);
        console.log("Трикутник намальовано!");
    }

    // Запускаємо малювання першого (і єдиного в цьому прикладі) кадру
    frame();

}

// Запускаємо основну асинхронну функцію та ловимо можливі помилки
main().catch(err => {
    displayError(err.message);
});
