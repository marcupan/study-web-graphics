// Імпортуємо потрібні частини gl-matrix (доступна глобально завдяки script в HTML)
const {mat4, vec3} = glMatrix;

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

// --- Нова допоміжна функція для завантаження зображення ---
async function loadImage(url) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = (err) => reject(new Error(`Не вдалося завантажити зображення: ${url}. Помилка: ${err}`));
        // Якщо запускаєте локально без сервера, CORS може блокувати зображення з інших доменів.
        // img.crossOrigin = "anonymous"; // Спробуйте це, якщо є проблеми з CORS
        img.src = url;
    });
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

    // 2. Завантаження Ресурсів (Шейдери та Зображення)
    updateInfo('Завантаження ресурсів...');
    let vertexShaderSource, fragmentShaderSource, textureImage;
    try {
        [vertexShaderSource, fragmentShaderSource, textureImage] = await Promise.all([
            loadFile('vertex.glsl'), // Новий VS
            loadFile('fragment.glsl'),// Старий FS
            loadImage('texture.png') // !!! Переконайтесь, що файл існує !!!
        ]);
        console.log("Шейдери та зображення завантажено.");
    } catch (error) {
        displayError("Не вдалося завантажити ресурси", error);
        return;
    }

    // 3. Компіляція Шейдерів та Створення Програми
    updateInfo('Компіляція шейдерів...');
    let vertexShader, fragmentShader, program;
    try { // ... (як раніше) ...
        vertexShader = compileShader(gl, vertexShaderSource, gl.VERTEX_SHADER);
        fragmentShader = compileShader(gl, fragmentShaderSource, gl.FRAGMENT_SHADER);
        program = createProgram(gl, vertexShader, fragmentShader);
        console.log("Програму WebGL створено.");
    } catch (error) {
        displayError("Помилка ініціалізації програми", error);
        return;
    } finally {
        if (vertexShader) gl.deleteShader(vertexShader);
        if (fragmentShader) gl.deleteShader(fragmentShader);
    }

    // 4. Створення Буфера Вершин (Позиція + UV)
    // (Без змін порівняно з текстурним прикладом)
    const vertexData = new Float32Array([-0.5, 0.5, 0.0, 0.0, -0.5, -0.5, 0.0, 1.0, 0.5, 0.5, 1.0, 0.0, -0.5, -0.5, 0.0, 1.0, 0.5, -0.5, 1.0, 1.0, 0.5, 0.5, 1.0, 0.0]);
    const vertexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertexData, gl.STATIC_DRAW);
    const BYTES_PER_FLOAT = 4;
    const POSITION_COMPONENTS = 2;
    const TEXCOORD_COMPONENTS = 2;
    const VERTEX_STRIDE_BYTES = (POSITION_COMPONENTS + TEXCOORD_COMPONENTS) * BYTES_PER_FLOAT;

    // 5. Налаштування Атрибутів та Отримання Локацій Uniform
    updateInfo('Налаштування атрибутів (VAO) та отримання локацій uniform...');
    const positionAttributeLocation = 0; // layout(location = 0)
    const texcoordAttributeLocation = 1; // layout(location = 1)
    const textureUniformLocation = gl.getUniformLocation(program, 'u_texture');
    const matrixUniformLocation = gl.getUniformLocation(program, 'u_matrix'); // <-- Локація матриці
    if (textureUniformLocation === null || matrixUniformLocation === null) {
        displayError("Не вдалося отримати локації uniform 'u_texture' або 'u_matrix'.");
        return;
    }

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
    // Позиція
    gl.enableVertexAttribArray(positionAttributeLocation);
    gl.vertexAttribPointer(positionAttributeLocation, POSITION_COMPONENTS, gl.FLOAT, false, VERTEX_STRIDE_BYTES, 0);
    // Текстурні координати
    gl.enableVertexAttribArray(texcoordAttributeLocation);
    gl.vertexAttribPointer(texcoordAttributeLocation, TEXCOORD_COMPONENTS, gl.FLOAT, false, VERTEX_STRIDE_BYTES, POSITION_COMPONENTS * BYTES_PER_FLOAT);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    console.log("VAO налаштовано.");

    // 6. Налаштування Текстури WebGL
    // (Без змін порівняно з текстурним прикладом)
    updateInfo('Налаштування текстури...');
    const texture = gl.createTexture();
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, textureImage);
    gl.bindTexture(gl.TEXTURE_2D, null);
    console.log("Текстуру WebGL налаштовано.");

    // 7. Цикл Анімації та Рендерингу
    updateInfo('Запуск циклу анімації...');
    const matrix = mat4.create(); // Створюємо матрицю один раз поза циклом

    function frame(time) {
        // --- Розрахунок Матриці Трансформації ---
        const now = time * 0.001; // Час в секундах
        const rotation = now * 1.0; // Обертання
        const scale = 0.6 + Math.sin(now * 1.5) * 0.2; // Масштаб

        mat4.identity(matrix); // Починаємо з одиничної матриці
        // Порядок трансформацій важливий! Зазвичай Scale -> Rotate -> Translate
        mat4.translate(matrix, matrix, [Math.cos(now * 0.7) * 0.3, 0, 0]); // Рух вліво-вправо
        mat4.rotateZ(matrix, matrix, rotation); // Обертання навколо Z
        mat4.scale(matrix, matrix, [scale, scale, 1]); // Масштабування

        // --- Рендеринг ---
        gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
        gl.clearColor(0.1, 0.1, 0.1, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        gl.useProgram(program); // Активуємо програму
        gl.bindVertexArray(vao); // Активуємо атрибути

        // --- Встановлення Uniforms ---
        // Текстура (юніт 0)
        gl.uniform1i(textureUniformLocation, 0);
        // Матриця трансформації
        gl.uniformMatrix4fv(matrixUniformLocation, false, matrix);

        // --- Прив'язка Текстури ---
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);

        // --- Малювання ---
        gl.drawArrays(gl.TRIANGLES, 0, 6); // 6 вершин квадрата

        updateInfo(`Кадр. Час: ${time.toFixed(0)}ms`);
        requestAnimationFrame(frame); // Запит наступного кадру
    }

    // Запуск циклу анімації
    requestAnimationFrame(frame);
}

// Запускаємо основну асинхронну функцію
main().catch(error => {
    displayError("Виникла критична помилка JavaScript", error);
});
