// --- Допоміжні функції ---
function displayError(message, errorObject) {
    const errorDiv = document.getElementById('error-message');
    const infoDiv = document.getElementById('info');
    const fullMessage = errorObject ? `${message}: ${errorObject}` : message;
    if (errorDiv) {
        errorDiv.textContent = `Помилка WebGL: ${fullMessage}`;
        errorDiv.style.display = 'block';
    }
    if (infoDiv) {
        infoDiv.textContent = 'Помилка!';
    }
    console.error(`Помилка WebGL: ${message}`, errorObject || '');
}

function updateInfo(message) {
    const infoDiv = document.getElementById('info');
    if (infoDiv) infoDiv.textContent = message;
}

// Функція для завантаження файлу (напр., шейдера)
async function loadFile(url) {
    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Не вдалося завантажити файл '${url}': ${response.statusText}`);
        }
        return await response.text();
    } catch (err) {
        throw new Error(`Помилка мережі при завантаженні '${url}': ${err.message}`);
    }
}

function compileShader(gl, source, type) { /* ... */
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const info = gl.getShaderInfoLog(shader);
        const typeString = type === gl.VERTEX_SHADER ? 'VERTEX' : 'FRAGMENT';
        gl.deleteShader(shader);
        throw new Error(`Помилка компіляції ${typeString} шейдера:\n${info}`);
    }
    return shader;
}

function createProgram(gl, vertexShader, fragmentShader) { /* ... */
    const program = gl.createProgram();
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const info = gl.getProgramInfoLog(program);
        gl.deleteProgram(program);
        throw new Error(`Помилка лінкування програми:\n${info}`);
    }
    return program;
}

// --- Основна Асинхронна Функція ---
async function main() {
    updateInfo('Ініціалізація WebGL 2...');
    // 1. Отримання Canvas та Контексту WebGL 2
    const canvas = document.getElementById('webgl-canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) {
        displayError("WebGL 2 не підтримується.");
        return;
    }
    console.log("WebGL 2 контекст отримано.");

    // 2. Завантаження Шейдерів
    updateInfo('Завантаження шейдерів...');
    let vertexShaderSource, fragmentShaderSource;
    try {
        vertexShaderSource = await loadFile('vertex.glsl'); // Новий вершинний шейдер
        fragmentShaderSource = await loadFile('fragment.glsl'); // Новий фрагментний шейдер
        console.log("Файли шейдерів завантажено.");
    } catch (error) {
        displayError("Не вдалося завантажити файли шейдерів", error);
        return;
    }

    // 3. Компіляція Шейдерів та Створення Програми
    updateInfo('Компіляція шейдерів та створення програми...');
    let vertexShader, fragmentShader, program;
    try { // ... (як раніше) ...
        vertexShader = compileShader(gl, vertexShaderSource, gl.VERTEX_SHADER);
        fragmentShader = compileShader(gl, fragmentShaderSource, gl.FRAGMENT_SHADER);
        program = createProgram(gl, vertexShader, fragmentShader);
        console.log("Програму WebGL створено та злінковано.");
    } catch (error) {
        displayError("Помилка ініціалізації програми", error);
        return;
    } finally {
        if (vertexShader) gl.deleteShader(vertexShader);
        if (fragmentShader) gl.deleteShader(fragmentShader);
    }

    // 4. Створення Буфера та Завантаження Чергування Даних (Interleaved)
    updateInfo('Створення буфера вершин (позиція + колір)...');
    // Дані: [Pos(X,Y), Color(R,G,B,A), Pos, Color, ...]
    const vertexData = new Float32Array([
        // Вершина 1 (Верхня, Червона)
        0.0, 0.5, 1.0, 0.0, 0.0, 1.0,
        // Вершина 2 (Ліва нижня, Зелена)
        -0.5, -0.5, 0.0, 1.0, 0.0, 1.0,
        // Вершина 3 (Права нижня, Синя)
        0.5, -0.5, 0.0, 0.0, 1.0, 1.0
    ]);
    const BYTES_PER_FLOAT = Float32Array.BYTES_PER_ELEMENT; // = 4
    const POSITION_COMPONENTS = 2;
    const COLOR_COMPONENTS = 4;
    const FLOATS_PER_VERTEX = POSITION_COMPONENTS + COLOR_COMPONENTS; // = 6
    const VERTEX_STRIDE_BYTES = FLOATS_PER_VERTEX * BYTES_PER_FLOAT; // = 24 байти

    const vertexBuffer = gl.createBuffer();
    if (!vertexBuffer) {
        displayError("Не вдалося створити буфер вершин.");
        return;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertexData, gl.STATIC_DRAW);
    console.log("Дані вершин завантажено.");

    // 5. Налаштування Атрибутів Вершин (VAO) для двох атрибутів
    updateInfo('Налаштування атрибутів (VAO)...');
    // Використовуємо явні локації з GLSL: 0 для позиції, 1 для кольору
    const positionAttributeLocation = 0;
    const colorAttributeLocation = 1;

    const vao = gl.createVertexArray();
    if (!vao) {
        displayError("Не вдалося створити VAO.");
        return;
    }
    gl.bindVertexArray(vao); // Починаємо запис стану в VAO

    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer); // Буфер, з якого читаємо

    // Налаштування атрибута ПОЗИЦІЇ (location = 0)
    gl.enableVertexAttribArray(positionAttributeLocation);
    gl.vertexAttribPointer(
        positionAttributeLocation, // Індекс атрибута
        POSITION_COMPONENTS,     // Кількість компонентів (2 для vec2)
        gl.FLOAT,                // Тип даних
        false,                   // Не нормалізувати
        VERTEX_STRIDE_BYTES,     // Крок між вершинами
        0                        // Зміщення для позиції (починається з 0)
    );

    // Налаштування атрибута КОЛЬОРУ (location = 1)
    gl.enableVertexAttribArray(colorAttributeLocation);
    gl.vertexAttribPointer(
        colorAttributeLocation,  // Індекс атрибута
        COLOR_COMPONENTS,        // Кількість компонентів (4 для vec4)
        gl.FLOAT,                // Тип даних
        false,                   // Не нормалізувати
        VERTEX_STRIDE_BYTES,     // Крок між вершинами (той самий)
        POSITION_COMPONENTS * BYTES_PER_FLOAT // Зміщення для кольору (після даних позиції)
    );

    gl.bindVertexArray(null); // Завершуємо запис стану в VAO
    gl.bindBuffer(gl.ARRAY_BUFFER, null); // Відв'язуємо буфер
    console.log("VAO налаштовано для позиції та кольору.");


    // 6. Рендеринг
    updateInfo('Рендеринг...');
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.clearColor(0.0, 0.0, 0.0, 1.0); // Чорний фон
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(program);   // Активуємо програму
    gl.bindVertexArray(vao); // Активуємо налаштування атрибутів

    // Малюємо трикутник (3 вершини)
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    updateInfo('Кольоровий трикутник намальовано!');
    console.log("Кольоровий трикутник намальовано!");

    // Очистка ресурсів (в реальному додатку)
    // gl.deleteBuffer(vertexBuffer);
    // gl.deleteVertexArray(vao);
    // gl.deleteProgram(program);
}

// Запускаємо основну асинхронну функцію
main().catch(error => {
    displayError("Виникла критична помилка JavaScript", error);
});
