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

// Функція компіляції шейдера
function compileShader(gl, source, type) {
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

// Функція створення та лінкування програми
function createProgram(gl, vertexShader, fragmentShader) {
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

    // 2. Асинхронне Завантаження Шейдерів GLSL з файлів
    updateInfo('Завантаження шейдерів...');
    let vertexShaderSource, fragmentShaderSource;
    try {
        vertexShaderSource = await loadFile('vertex.glsl');
        fragmentShaderSource = await loadFile('fragment.glsl');
        console.log("Файли шейдерів завантажено.");
    } catch (error) {
        displayError("Не вдалося завантажити файли шейдерів", error);
        return;
    }

    // 3. Компіляція Шейдерів та Створення Програми
    updateInfo('Компіляція шейдерів та створення програми...');
    let vertexShader, fragmentShader, program;
    try {
        vertexShader = compileShader(gl, vertexShaderSource, gl.VERTEX_SHADER);
        fragmentShader = compileShader(gl, fragmentShaderSource, gl.FRAGMENT_SHADER);
        program = createProgram(gl, vertexShader, fragmentShader);
        console.log("Програму WebGL створено та злінковано.");
    } catch (error) {
        displayError("Помилка ініціалізації програми", error);
        return; // Зупиняємо виконання
    } finally {
        // Шейдери більше не потрібні після лінкування
        if (vertexShader) gl.deleteShader(vertexShader);
        if (fragmentShader) gl.deleteShader(fragmentShader);
    }

    // 4. Створення Буфера Вершин та Завантаження Даних
    updateInfo('Створення буфера вершин...');
    const positions = new Float32Array([0.0, 0.5, -0.5, -0.5, 0.5, -0.5]);
    const positionBuffer = gl.createBuffer();
    if (!positionBuffer) {
        displayError("Не вдалося створити буфер вершин.");
        return;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    console.log("Дані вершин завантажено.");

    // 5. Налаштування Атрибутів Вершин (VAO)
    updateInfo('Налаштування атрибутів (VAO)...');
    // Отримуємо локацію атрибута (індекс 0, як вказано в layout(location = 0))
    const positionAttributeLocation = 0; // Можна також gl.getAttribLocation(program, 'a_position');

    const vao = gl.createVertexArray();
    if (!vao) {
        displayError("Не вдалося створити VAO.");
        return;
    }
    gl.bindVertexArray(vao); // Починаємо запис стану в VAO

    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer); // Вказуємо, з якого буфера читати
    gl.enableVertexAttribArray(positionAttributeLocation); // Вмикаємо атрибут
    gl.vertexAttribPointer(
        positionAttributeLocation, // Індекс атрибута
        2,         // Кількість компонентів (vec2)
        gl.FLOAT,  // Тип даних
        false,     // Не нормалізувати
        0,         // Stride (0 = щільно упаковані)
        0          // Offset (починати з початку буфера)
    );

    gl.bindVertexArray(null); // Завершуємо запис стану в VAO
    gl.bindBuffer(gl.ARRAY_BUFFER, null); // Відв'язуємо буфер
    console.log("VAO налаштовано.");


    // 6. Рендеринг
    updateInfo('Рендеринг...');
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.clearColor(0.0, 0.0, 0.0, 1.0); // Чорний фон
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(program);   // Активуємо нашу програму
    gl.bindVertexArray(vao); // Активуємо налаштування атрибутів

    // Малюємо трикутник
    gl.drawArrays(gl.TRIANGLES, 0, 3); // 3 вершини

    updateInfo('Трикутник намальовано!');
    console.log("Трикутник намальовано!");

    // Очистка ресурсів WebGL (в реальному додатку)
    // gl.deleteBuffer(positionBuffer);
    // gl.deleteVertexArray(vao);
    // gl.deleteProgram(program);
}

// Запускаємо основну асинхронну функцію
main().catch(error => {
    displayError("Виникла критична помилка JavaScript", error);
});
