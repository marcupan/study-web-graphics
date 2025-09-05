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

    // 2. Завантаження Шейдерів
    updateInfo('Завантаження шейдерів...');
    let vertexShaderSource, fragmentShaderSource;
    try {
        vertexShaderSource = await loadFile('vertex.glsl'); // Використовуємо старий VS
        fragmentShaderSource = await loadFile('fragment.glsl'); // Новий FS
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

    // 4. Створення Буфера Вершин та Завантаження Даних (Позиції Квадрата)
    updateInfo('Створення буфера вершин для квадрата...');
    // 6 вершин для 2 трикутників, що утворюють квадрат [-0.5, 0.5]
    const positions = new Float32Array([
        -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, // Трикутник 1
        -0.5, -0.5, 0.5, -0.5, 0.5, 0.5  // Трикутник 2
    ]);
    const positionBuffer = gl.createBuffer();
    if (!positionBuffer) {
        displayError("Не вдалося створити буфер вершин.");
        return;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    console.log("Дані вершин (позиції квадрата) завантажено.");

    // 5. Налаштування Атрибутів (тільки позиція) та Отримання Локації Uniform
    updateInfo('Налаштування атрибутів (VAO) та отримання локації uniform...');
    // Атрибут позиції (location = 0)
    const positionAttributeLocation = 0;

    // ----> Отримуємо локацію Uniform 'u_color' <----
    const colorUniformLocation = gl.getUniformLocation(program, 'u_color');
    if (colorUniformLocation === null) {
        displayError("Не вдалося отримати локацію uniform 'u_color'.");
        return;
    }
    console.log("Локацію uniform 'u_color' отримано:", colorUniformLocation);


    const vao = gl.createVertexArray();
    if (!vao) {
        displayError("Не вдалося створити VAO.");
        return;
    }
    gl.bindVertexArray(vao); // Починаємо запис стану в VAO

    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer); // Буфер, з якого читати
    gl.enableVertexAttribArray(positionAttributeLocation); // Вмикаємо атрибут позиції
    gl.vertexAttribPointer(
        positionAttributeLocation, 2, gl.FLOAT, false, 0, 0 // Налаштування для позиції
    );
    // Атрибут кольору не налаштовуємо

    gl.bindVertexArray(null); // Завершуємо запис стану в VAO
    gl.bindBuffer(gl.ARRAY_BUFFER, null); // Відв'язуємо буфер
    console.log("VAO налаштовано (тільки позиція).");


    // 6. Рендеринг з Встановленням Uniform
    updateInfo('Рендеринг...');
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.clearColor(0.0, 0.0, 0.0, 1.0); // Чорний фон
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(program);   // Активуємо програму

    // ----> Встановлюємо значення Uniform 'u_color' <----
    // Встановлюємо жовтий колір (R=1, G=1, B=0, A=1)
    gl.uniform4f(colorUniformLocation, 1.0, 1.0, 0.0, 1.0);

    gl.bindVertexArray(vao); // Активуємо налаштування атрибутів

    // Малюємо квадрат (6 вершин)
    gl.drawArrays(gl.TRIANGLES, 0, 6); // <-- Змінено кількість вершин на 6

    updateInfo('Квадрат з uniform кольором намальовано!');
    console.log("Квадрат намальовано!");

    // Очистка ресурсів (в реальному додатку)
    // gl.deleteBuffer(positionBuffer);
    // gl.deleteVertexArray(vao);
    // gl.deleteProgram(program);
}

// Запускаємо основну асинхронну функцію
main().catch(error => {
    displayError("Виникла критична помилка JavaScript", error);
});
