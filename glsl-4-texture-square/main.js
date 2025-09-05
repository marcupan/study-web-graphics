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
            loadFile('vertex.glsl'),
            loadFile('fragment.glsl'),
            loadImage('texture.png') // !!! Переконайтесь, що файл texture.png існує !!!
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
    updateInfo('Створення буфера вершин (позиція + UV)...');
    // Дані: [Pos(X,Y), UV(U,V), Pos, UV, ...]
    const vertexData = new Float32Array([
        // Трикутник 1 (TL, BL, TR)   X,    Y,   U,   V
        -0.5, 0.5, 0.0, 0.0, // Ліва верхня
        -0.5, -0.5, 0.0, 1.0, // Ліва нижня
        0.5, 0.5, 1.0, 0.0, // Права верхня
        // Трикутник 2 (BL, BR, TR)   X,    Y,   U,   V
        -0.5, -0.5, 0.0, 1.0, // Ліва нижня
        0.5, -0.5, 1.0, 1.0, // Права нижня
        0.5, 0.5, 1.0, 0.0  // Права верхня
    ]);
    const BYTES_PER_FLOAT = Float32Array.BYTES_PER_ELEMENT; // 4
    const POSITION_COMPONENTS = 2;
    const TEXCOORD_COMPONENTS = 2;
    const FLOATS_PER_VERTEX = POSITION_COMPONENTS + TEXCOORD_COMPONENTS; // 4
    const VERTEX_STRIDE_BYTES = FLOATS_PER_VERTEX * BYTES_PER_FLOAT; // 16 байт

    const vertexBuffer = gl.createBuffer();
    if (!vertexBuffer) {
        displayError("Не вдалося створити буфер вершин.");
        return;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertexData, gl.STATIC_DRAW);
    console.log("Дані вершин завантажено.");

    // 5. Налаштування Атрибутів та Отримання Локації Uniform
    updateInfo('Налаштування атрибутів (VAO) та отримання локації uniform...');
    // Використовуємо явні локації з GLSL: 0 для позиції, 1 для UV
    const positionAttributeLocation = 0;
    const texcoordAttributeLocation = 1;
    // Отримуємо локацію uniform семплера текстури
    const textureUniformLocation = gl.getUniformLocation(program, 'u_texture');
    if (textureUniformLocation === null) {
        displayError("Не вдалося отримати локацію uniform 'u_texture'.");
        return;
    }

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
        positionAttributeLocation, POSITION_COMPONENTS, gl.FLOAT, false,
        VERTEX_STRIDE_BYTES, 0 // Offset 0
    );

    // Налаштування атрибута ТЕКСТУРНИХ КООРДИНАТ (location = 1)
    gl.enableVertexAttribArray(texcoordAttributeLocation);
    gl.vertexAttribPointer(
        texcoordAttributeLocation, TEXCOORD_COMPONENTS, gl.FLOAT, false,
        VERTEX_STRIDE_BYTES, POSITION_COMPONENTS * BYTES_PER_FLOAT // Offset = 2 floats
    );

    gl.bindVertexArray(null); // Завершуємо запис стану в VAO
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    console.log("VAO налаштовано для позиції та UV.");


    // 6. Налаштування Текстури WebGL
    updateInfo('Налаштування текстури...');
    const texture = gl.createTexture();
    if (!texture) {
        displayError("Не вдалося створити текстуру WebGL.");
        return;
    }

    // Налаштування текстури (робимо ДО завантаження даних)
    // Перевертаємо зображення по осі Y при завантаженні, оскільки WebGL
    // та веб-зображення часто мають різний напрямок осі Y для текстур.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

    gl.activeTexture(gl.TEXTURE0); // Активуємо текстурний юніт 0
    gl.bindTexture(gl.TEXTURE_2D, texture); // Робимо нашу текстуру поточною

    // Параметри фільтрації та повторення
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); // Можна використати NEAREST
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); // Можна використати NEAREST

    // Завантажуємо дані зображення в текстуру
    gl.texImage2D(
        gl.TEXTURE_2D, 0, gl.RGBA, // internalFormat
        gl.RGBA, gl.UNSIGNED_BYTE,   // srcFormat, srcType
        textureImage                 // Джерело
    );

    // Опціонально: генеруємо міпмапи для кращої якості при масштабуванні
    // Якщо використовуєте міпмапи, встановіть MIN_FILTER відповідно (напр., gl.LINEAR_MIPMAP_LINEAR)
    // gl.generateMipmap(gl.TEXTURE_2D);

    gl.bindTexture(gl.TEXTURE_2D, null); // Відв'язуємо текстуру
    console.log("Текстуру WebGL налаштовано.");


    // 7. Рендеринг
    updateInfo('Рендеринг...');
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.clearColor(0.1, 0.1, 0.1, 1.0); // Сірий фон
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(program);   // Активуємо програму
    gl.bindVertexArray(vao); // Активуємо налаштування атрибутів

    // --- Налаштування текстури для рендерингу ---
    gl.activeTexture(gl.TEXTURE0); // Активуємо текстурний юніт 0
    gl.bindTexture(gl.TEXTURE_2D, texture); // Прив'язуємо нашу текстуру до юніта 0
    // Повідомляємо uniform семплеру 'u_texture', щоб він використовував юніт 0
    gl.uniform1i(textureUniformLocation, 0);

    // Малюємо квадрат (6 вершин)
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    updateInfo('Текстурований квадрат намальовано!');
    console.log("Текстурований квадрат намальовано!");

    // Очистка ресурсів (в реальному додатку)
    // gl.deleteBuffer(vertexBuffer);
    // gl.deleteVertexArray(vao);
    // gl.deleteTexture(texture);
    // gl.deleteProgram(program);
}

// Запускаємо основну асинхронну функцію
main().catch(error => {
    displayError("Виникла критична помилка JavaScript", error);
});
