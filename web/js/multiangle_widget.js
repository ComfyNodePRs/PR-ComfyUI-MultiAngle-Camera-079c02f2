/**
 * ComfyUI 多角度相机控制器 - 前端 Widget 实现
 * 提供 3D 球体交互控制器，支持鼠标拖拽旋转、预设角度切换、参数滑块调节
 */

import { app } from "../../scripts/app.js";

// ==================== 预设定义 ====================
const PRESETS = {
    custom:      { yaw: 0,   pitch: 0,   zoom: 1.0, label: "自定义" },
    fisheye:     { yaw: 0,   pitch: 0,   zoom: 2.5, label: "鱼眼视角" },
    tilted:      { yaw: 45,  pitch: -15, zoom: 1.0, label: "倾斜视角" },
    front_top:   { yaw: 0,   pitch: 60,  zoom: 1.0, label: "正面俯拍" },
    front_bottom:{ yaw: 0,   pitch: -30, zoom: 1.0, label: "正面仰拍" },
    panorama_top:{ yaw: 0,   pitch: 89,  zoom: 2.0, label: "全景俯拍" },
    back:        { yaw: 180, pitch: 0,   zoom: 1.0, label: "背面视角" },
};

// ==================== 景别标签 ====================
function getZoomLabel(zoom) {
    if (zoom < 0.5) return "近景";
    if (zoom > 2.0) return "远景";
    return "中景";
}

// ==================== Three.js 动态加载 ====================
let threeLoaded = false;
let threeLoadPromise = null;
let THREE = null;
let OrbitControls = null;

/**
 * 动态加载 Three.js 和 OrbitControls（使用共享 Promise 防止并发竞态）
 * @returns {Promise<boolean>} 是否加载成功
 */
async function loadThreeJS() {
    if (threeLoaded) return true;
    if (threeLoadPromise) return threeLoadPromise;

    threeLoadPromise = new Promise((resolve) => {
        // 检查是否已加载
        if (window.THREE) {
            THREE = window.THREE;
            threeLoaded = true;
            resolve(true);
            return;
        }

        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js";
        script.onload = () => {
            THREE = window.THREE;
            // 尝试加载 OrbitControls
            const orbitScript = document.createElement("script");
            orbitScript.src = "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/js/controls/OrbitControls.js";
            orbitScript.onload = () => {
                if (THREE.OrbitControls) {
                    OrbitControls = THREE.OrbitControls;
                }
                threeLoaded = true;
                resolve(true);
            };
            orbitScript.onerror = () => {
                // OrbitControls 加载失败，使用自定义拖拽逻辑
                threeLoaded = true;
                resolve(true);
            };
            document.head.appendChild(orbitScript);
        };
        script.onerror = () => {
            console.warn("[MultiAngleCamera] Three.js 加载失败，将使用降级方案");
            threeLoaded = false;
            threeLoadPromise = null;
            resolve(false);
        };
        document.head.appendChild(script);
    });

    return threeLoadPromise;
}

// ==================== 样式定义 ====================
const STYLES = {
    container: `
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 8px;
        background: var(--comfy-menu-bg, #1e1e2e);
        border-radius: 8px;
        font-family: var(--comfy-font-family, Arial, sans-serif);
        color: var(--input-text, #ddd);
        user-select: none;
    `,
    presetRow: `
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        justify-content: center;
        width: 100%;
    `,
    presetButton: `
        flex: 1;
        min-width: 60px;
        padding: 5px 6px;
        font-size: 12px;
        border: 1px solid var(--border-color, #555);
        border-radius: 4px;
        background: var(--comfy-input-bg, #2a2a3a);
        color: var(--input-text, #ccc);
        cursor: pointer;
        transition: all 0.2s;
        white-space: nowrap;
        text-align: center;
    `,
    presetButtonActive: `
        background: var(--comfy-button-bg, #4a90d9);
        color: #fff;
        border-color: var(--comfy-button-bg, #4a90d9);
    `,
    mainArea: `
        display: flex;
        gap: 8px;
        align-items: flex-start;
    `,
    canvasWrapper: `
        position: relative;
        width: 160px;
        min-width: 160px;
        border-radius: 6px;
        overflow: hidden;
        border: 1px solid var(--border-color, #444);
        background: #0a0a0a;
        cursor: grab;
    `,
    canvasWrapperGrabbing: `
        cursor: grabbing;
    `,
    controlPanel: `
        display: flex;
        flex-direction: column;
        gap: 6px;
        flex: 1;
        min-width: 140px;
        padding-top: 2px;
    `,
    sliderGroup: `
        display: flex;
        flex-direction: column;
        gap: 2px;
    `,
    sliderLabel: `
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-size: 11px;
        color: var(--input-text, #aaa);
    `,
    slider: `
        -webkit-appearance: none;
        appearance: none;
        width: 100%;
        height: 6px;
        border-radius: 3px;
        background: var(--comfy-input-bg, #333);
        outline: none;
        cursor: pointer;
    `,
    sliderThumb: `
        -webkit-appearance: none;
        appearance: none;
        width: 14px;
        height: 14px;
        border-radius: 50%;
        background: var(--comfy-button-bg, #4a90d9);
        cursor: pointer;
        border: 2px solid rgba(255,255,255,0.3);
    `,
    toggleRow: `
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 11px;
        color: var(--input-text, #aaa);
        margin-top: 4px;
    `,
    toggle: `
        position: relative;
        width: 36px;
        height: 20px;
        border-radius: 10px;
        background: var(--comfy-input-bg, #444);
        cursor: pointer;
        transition: background 0.3s;
        border: 1px solid var(--border-color, #555);
    `,
    toggleActive: `
        background: var(--comfy-button-bg, #4a90d9);
    `,
    toggleKnob: `
        position: absolute;
        top: 2px;
        left: 2px;
        width: 14px;
        height: 14px;
        border-radius: 50%;
        background: #fff;
        transition: transform 0.3s;
    `,
    toggleKnobActive: `
        transform: translateX(16px);
    `,
};

// ==================== 注入全局样式 ====================
function injectGlobalStyles() {
    if (document.getElementById("multiangle-camera-styles")) return;

    const styleEl = document.createElement("style");
    styleEl.id = "multiangle-camera-styles";
    styleEl.textContent = `
        .multiangle-slider::-webkit-slider-thumb {
            -webkit-appearance: none;
            appearance: none;
            width: 14px;
            height: 14px;
            border-radius: 50%;
            background: var(--comfy-button-bg, #4a90d9);
            cursor: pointer;
            border: 2px solid rgba(255,255,255,0.3);
            margin-top: -4px;
        }
        .multiangle-slider::-moz-range-thumb {
            width: 14px;
            height: 14px;
            border-radius: 50%;
            background: var(--comfy-button-bg, #4a90d9);
            cursor: pointer;
            border: 2px solid rgba(255,255,255,0.3);
        }
        .multiangle-slider::-webkit-slider-runnable-track {
            height: 6px;
            border-radius: 3px;
            background: linear-gradient(to right, var(--comfy-button-bg, #4a90d9) 0%, var(--comfy-button-bg, #4a90d9) var(--fill, 50%), var(--comfy-input-bg, #333) var(--fill, 50%), var(--comfy-input-bg, #333) 100%);
        }
        .multiangle-slider::-moz-range-track {
            height: 6px;
            border-radius: 3px;
            background: var(--comfy-input-bg, #333);
        }
        .multiangle-preset-btn:hover {
            filter: brightness(1.2);
        }
    `;
    document.head.appendChild(styleEl);
}

// ==================== 3D 球体渲染器 ====================
class CameraSphereRenderer {
    /**
     * @param {HTMLElement} canvasWrapper - 承载 canvas 的容器元素
     * @param {Function} onAngleChange - 角度变化回调 (yaw, pitch, zoom) => void
     */
    constructor(canvasWrapper, onAngleChange) {
        this.wrapper = canvasWrapper;
        this.onAngleChange = onAngleChange;
        this.yaw = 0;
        this.pitch = 0;
        this.zoom = 1.0;
        this.isDragging = false;
        this.lastMouseX = 0;
        this.lastMouseY = 0;
        this.renderer = null;
        this.scene = null;
        this.camera = null;
        this.sphere = null;
        this.latitudeLines = [];
        this.longitudeLines = [];
        this.indicator = null;
        this.animationId = null;
        this.initialized = false;

        // 图像缩略图相关
        this.thumbnailPlane = null;
        this.thumbnailTexture = null;
        this._thumbnailImg = null; // 保存 Image 对象用于后续更新
        this._fallbackThumbnailImg = null; // 降级模式的缩略图 Image
    }

    /**
     * 初始化 Three.js 场景
     */
    async init() {
        if (!THREE) {
            this._createFallbackCanvas();
            return;
        }

        const width = this.wrapper.clientWidth || 160;
        const height = this.wrapper.clientHeight || 180;

        // 创建渲染器
        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
        this.renderer.setSize(width, height);
        this.renderer.setPixelRatio(window.devicePixelRatio);
        this.renderer.setClearColor(0x0a0a0a, 1);
        this.wrapper.appendChild(this.renderer.domElement);

        // 创建场景
        this.scene = new THREE.Scene();

        // 创建相机
        this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
        this.camera.position.set(0, 0, 3);
        this.camera.lookAt(0, 0, 0);

        // 创建经纬线球体
        this._createWireframeSphere();

        // 创建方向指示器（小球标记当前角度位置）
        this._createIndicator();

        // 创建坐标轴辅助线
        this._createAxes();

        // 创建缩略图占位（后续通过 setThumbnail 更新图片）
        this._createThumbnailPlaceholder();

        // 绑定鼠标事件
        this._bindMouseEvents();

        // 开始渲染循环
        this._animate();

        this.initialized = true;
    }

    /**
     * 创建线框球体（经纬线网格）
     */
    _createWireframeSphere() {
        // 半透明球面
        const sphereGeo = new THREE.SphereGeometry(1, 32, 32);
        const sphereMat = new THREE.MeshBasicMaterial({
            color: 0x333344,
            wireframe: true,
            transparent: true,
            opacity: 0.15,
        });
        this.sphere = new THREE.Mesh(sphereGeo, sphereMat);
        this.scene.add(this.sphere);

        // 经线（每隔 30° 一条）
        for (let lon = 0; lon < 360; lon += 30) {
            const points = [];
            for (let lat = -90; lat <= 90; lat += 2) {
                const phi = THREE.MathUtils.degToRad(90 - lat);
                const theta = THREE.MathUtils.degToRad(lon);
                const x = Math.sin(phi) * Math.cos(theta);
                const y = Math.cos(phi);
                const z = Math.sin(phi) * Math.sin(theta);
                points.push(new THREE.Vector3(x, y, z));
            }
            const lineGeo = new THREE.BufferGeometry().setFromPoints(points);
            const lineMat = new THREE.LineBasicMaterial({ color: 0x666688, transparent: true, opacity: 0.4 });
            const line = new THREE.Line(lineGeo, lineMat);
            this.scene.add(line);
            this.longitudeLines.push(line);
        }

        // 纬线（每隔 30° 一条）
        for (let lat = -60; lat <= 60; lat += 30) {
            const points = [];
            const phi = THREE.MathUtils.degToRad(90 - lat);
            for (let theta = 0; theta <= 360; theta += 2) {
                const thetaRad = THREE.MathUtils.degToRad(theta);
                const x = Math.sin(phi) * Math.cos(thetaRad);
                const y = Math.cos(phi);
                const z = Math.sin(phi) * Math.sin(thetaRad);
                points.push(new THREE.Vector3(x, y, z));
            }
            const lineGeo = new THREE.BufferGeometry().setFromPoints(points);
            const lineMat = new THREE.LineBasicMaterial({ color: 0x666688, transparent: true, opacity: 0.4 });
            const line = new THREE.Line(lineGeo, lineMat);
            this.scene.add(line);
            this.latitudeLines.push(line);
        }

        // 赤道加粗
        const equatorPoints = [];
        for (let theta = 0; theta <= 360; theta += 1) {
            const thetaRad = THREE.MathUtils.degToRad(theta);
            equatorPoints.push(new THREE.Vector3(Math.cos(thetaRad), 0, Math.sin(thetaRad)));
        }
        const equatorGeo = new THREE.BufferGeometry().setFromPoints(equatorPoints);
        const equatorMat = new THREE.LineBasicMaterial({ color: 0x8888aa, transparent: true, opacity: 0.6 });
        const equator = new THREE.Line(equatorGeo, equatorMat);
        this.scene.add(equator);
    }

    /**
     * 创建方向指示器小球
     */
    _createIndicator() {
        const indicatorGeo = new THREE.SphereGeometry(0.06, 16, 16);
        const indicatorMat = new THREE.MeshBasicMaterial({ color: 0x4a90d9 });
        this.indicator = new THREE.Mesh(indicatorGeo, indicatorMat);

        // 指示器发光效果
        const glowGeo = new THREE.SphereGeometry(0.1, 16, 16);
        const glowMat = new THREE.MeshBasicMaterial({
            color: 0x4a90d9,
            transparent: true,
            opacity: 0.3,
        });
        const glow = new THREE.Mesh(glowGeo, glowMat);
        this.indicator.add(glow);

        this._updateIndicatorPosition();
        this.scene.add(this.indicator);
    }

    /**
     * 创建缩略图占位平面（球体中心，billboard 模式）
     */
    _createThumbnailPlaceholder() {
        if (!THREE) return;
        // 创建一个小平面 (0.4 x 0.4)，位于球体中心
        const geo = new THREE.PlaneGeometry(0.4, 0.4);
        const mat = new THREE.MeshBasicMaterial({
            color: 0x222233,
            transparent: true,
            opacity: 0.0, // 初始不可见，有图片后才显示
            side: THREE.DoubleSide,
            depthWrite: false,
        });
        this.thumbnailPlane = new THREE.Mesh(geo, mat);
        this.thumbnailPlane.renderOrder = 1; // 确保渲染在球体前面
        this.scene.add(this.thumbnailPlane);
    }

    /**
     * 设置缩略图（Three.js 路径）
     * @param {HTMLImageElement} img - 图片元素
     */
    setThumbnail(img) {
        this._thumbnailImg = img;
        this._fallbackThumbnailImg = img;

        if (!THREE || !this.thumbnailPlane) return;

        // 清理旧纹理
        if (this.thumbnailTexture) {
            this.thumbnailTexture.dispose();
            this.thumbnailTexture = null;
        }

        if (!img) {
            // 无图片时隐藏
            this.thumbnailPlane.material.opacity = 0;
            this.thumbnailPlane.material.map = null;
            this.thumbnailPlane.material.needsUpdate = true;
            return;
        }

        // 计算宽高比，调整平面大小
        const maxDim = 0.845; // 最大尺寸（再放大30%）
        const aspect = img.naturalWidth / img.naturalHeight;
        let w, h;
        if (aspect >= 1) {
            w = maxDim;
            h = maxDim / aspect;
        } else {
            h = maxDim;
            w = maxDim * aspect;
        }

        // 更新平面几何体
        this.thumbnailPlane.geometry.dispose();
        this.thumbnailPlane.geometry = new THREE.PlaneGeometry(w, h);

        // 创建纹理
        const texture = new THREE.Texture(img);
        texture.needsUpdate = true;
        texture.colorSpace = THREE.SRGBColorSpace;
        this.thumbnailTexture = texture;

        this.thumbnailPlane.material.map = texture;
        this.thumbnailPlane.material.opacity = 0.9;
        this.thumbnailPlane.material.color.set(0xffffff);
        this.thumbnailPlane.material.needsUpdate = true;
    }

    /**
     * 创建坐标轴辅助线
     */
    _createAxes() {
        // Y轴（上下）
        const yAxisGeo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(0, -1.3, 0),
            new THREE.Vector3(0, 1.3, 0),
        ]);
        const yAxisMat = new THREE.LineBasicMaterial({ color: 0x44aa44, transparent: true, opacity: 0.3 });
        this.scene.add(new THREE.Line(yAxisGeo, yAxisMat));

        // X轴（左右）
        const xAxisGeo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(-1.3, 0, 0),
            new THREE.Vector3(1.3, 0, 0),
        ]);
        const xAxisMat = new THREE.LineBasicMaterial({ color: 0xaa4444, transparent: true, opacity: 0.3 });
        this.scene.add(new THREE.Line(xAxisGeo, xAxisMat));

        // Z轴（前后）
        const zAxisGeo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(0, 0, -1.3),
            new THREE.Vector3(0, 0, 1.3),
        ]);
        const zAxisMat = new THREE.LineBasicMaterial({ color: 0x4444aa, transparent: true, opacity: 0.3 });
        this.scene.add(new THREE.Line(zAxisGeo, zAxisMat));
    }

    /**
     * 更新指示器位置
     */
    _updateIndicatorPosition() {
        if (!this.indicator || !THREE) return;

        const yawRad = THREE.MathUtils.degToRad(this.yaw);
        const pitchRad = THREE.MathUtils.degToRad(this.pitch);

        const x = Math.cos(pitchRad) * Math.sin(yawRad);
        const y = Math.sin(pitchRad);
        const z = Math.cos(pitchRad) * Math.cos(yawRad);

        this.indicator.position.set(x, y, z);
    }

    /**
     * 绑定鼠标事件（自定义拖拽逻辑）
     */
    _bindMouseEvents() {
        const canvas = this.renderer.domElement;

        // 鼠标按下
        canvas.addEventListener("mousedown", (e) => {
            e.stopPropagation();
            e.preventDefault();
            this.isDragging = true;
            this.lastMouseX = e.clientX;
            this.lastMouseY = e.clientY;
            this.wrapper.style.cursor = "grabbing";
        });

        // 鼠标移动
        const onMouseMove = (e) => {
            if (!this.isDragging) return;
            e.stopPropagation();
            e.preventDefault();

            const deltaX = e.clientX - this.lastMouseX;
            const deltaY = e.clientY - this.lastMouseY;

            // 更新角度（鼠标水平移动控制 yaw，垂直移动控制 pitch）
            this.yaw += deltaX * 0.5;
            this.pitch -= deltaY * 0.5;

            // 限制范围
            this.yaw = Math.max(-180, Math.min(180, this.yaw));
            this.pitch = Math.max(-90, Math.min(90, this.pitch));

            this.lastMouseX = e.clientX;
            this.lastMouseY = e.clientY;

            this._updateIndicatorPosition();
            this.onAngleChange(this.yaw, this.pitch, this.zoom);
        };

        // 鼠标释放
        const onMouseUp = () => {
            if (this.isDragging) {
                this.isDragging = false;
                this.wrapper.style.cursor = "grab";
            }
        };

        // 滚轮控制 zoom
        canvas.addEventListener("wheel", (e) => {
            e.stopPropagation();
            e.preventDefault();

            const delta = e.deltaY > 0 ? 0.1 : -0.1;
            this.zoom = Math.max(0.1, Math.min(3.0, this.zoom + delta));

            this.onAngleChange(this.yaw, this.pitch, this.zoom);
        }, { passive: false });

        // 全局事件（拖拽时鼠标可能移出 canvas）
        document.addEventListener("mousemove", onMouseMove);
        document.addEventListener("mouseup", onMouseUp);

        // 存储清理函数
        this._cleanupFns = [
            () => document.removeEventListener("mousemove", onMouseMove),
            () => document.removeEventListener("mouseup", onMouseUp),
        ];
    }

    /**
     * 渲染循环
     */
    _animate() {
        this.animationId = requestAnimationFrame(() => this._animate());

        if (this.renderer && this.scene && this.camera) {
            // 根据当前 yaw/pitch 更新相机位置（球坐标）
            const yawRad = THREE.MathUtils.degToRad(this.yaw);
            const pitchRad = THREE.MathUtils.degToRad(this.pitch);
            const distance = 3 / this.zoom;

            this.camera.position.x = distance * Math.cos(pitchRad) * Math.sin(yawRad);
            this.camera.position.y = distance * Math.sin(pitchRad);
            this.camera.position.z = distance * Math.cos(pitchRad) * Math.cos(yawRad);
            this.camera.lookAt(0, 0, 0);

            // 让缩略图平面始终朝向相机（billboard）
            if (this.thumbnailPlane) {
                this.thumbnailPlane.quaternion.copy(this.camera.quaternion);
            }

            this.renderer.render(this.scene, this.camera);
        }
    }

    /**
     * 创建降级 canvas（Three.js 加载失败时使用）
     */
    _createFallbackCanvas() {
        const canvas = document.createElement("canvas");
        canvas.width = 160;
        canvas.height = 180;
        canvas.style.cssText = "width:100%;height:100%;";
        this.wrapper.appendChild(canvas);

        const ctx = canvas.getContext("2d");

        // 绘制简单的圆形占位图
        const drawFallback = () => {
            ctx.fillStyle = "#0a0a0a";
            ctx.fillRect(0, 0, 160, 180);

            // 绘制缩略图（如果有）
            if (this._fallbackThumbnailImg) {
                const maxThumbSize = 68; // 再放大30%
                const tw = this._fallbackThumbnailImg.naturalWidth;
                const th = this._fallbackThumbnailImg.naturalHeight;
                const aspect = tw / th;
                let dw, dh;
                if (aspect >= 1) {
                    dw = maxThumbSize;
                    dh = maxThumbSize / aspect;
                } else {
                    dh = maxThumbSize;
                    dw = maxThumbSize * aspect;
                }
                const dx = 80 - dw / 2;
                const dy = 90 - dh / 2;

                // 圆形裁剪
                ctx.save();
                ctx.beginPath();
                ctx.arc(80, 90, maxThumbSize / 2, 0, Math.PI * 2);
                ctx.clip();
                ctx.drawImage(this._fallbackThumbnailImg, dx, dy, dw, dh);
                ctx.restore();

                // 圆形边框
                ctx.beginPath();
                ctx.arc(80, 90, maxThumbSize / 2, 0, Math.PI * 2);
                ctx.strokeStyle = "#4a90d9";
                ctx.lineWidth = 1.5;
                ctx.stroke();
            }

            // 绘制圆形
            ctx.beginPath();
            ctx.arc(80, 90, 60, 0, Math.PI * 2);
            ctx.strokeStyle = "#555";
            ctx.lineWidth = 1;
            ctx.stroke();

            // 绘制十字线
            ctx.beginPath();
            ctx.moveTo(80, 30);
            ctx.lineTo(80, 150);
            ctx.moveTo(20, 90);
            ctx.lineTo(140, 90);
            ctx.strokeStyle = "#444";
            ctx.stroke();

            // 绘制指示点
            const yawRad = this.yaw * Math.PI / 180;
            const pitchRad = this.pitch * Math.PI / 180;
            const px = 80 + 55 * Math.sin(yawRad) * Math.cos(pitchRad);
            const py = 90 - 55 * Math.sin(pitchRad);
            ctx.beginPath();
            ctx.arc(px, py, 5, 0, Math.PI * 2);
            ctx.fillStyle = "#4a90d9";
            ctx.fill();

            // 角度文字
            ctx.fillStyle = "#aaa";
            ctx.font = "10px Arial";
            ctx.textAlign = "center";
            ctx.fillText(`Y: ${this.yaw.toFixed(0)}° P: ${this.pitch.toFixed(0)}°`, 80, 172);
        };

        // 降级拖拽事件（使用 document 级监听，与 Three.js 路径一致）
        let isDragging = false;
        let lastX = 0, lastY = 0;

        canvas.addEventListener("mousedown", (e) => {
            e.stopPropagation();
            e.preventDefault();
            isDragging = true;
            lastX = e.clientX;
            lastY = e.clientY;
        });

        // 全局鼠标移动（拖拽时鼠标可能移出 canvas）
        const onFallbackMouseMove = (e) => {
            if (!isDragging) return;
            e.stopPropagation();
            this.yaw = Math.max(-180, Math.min(180, this.yaw + (e.clientX - lastX) * 0.5));
            this.pitch = Math.max(-90, Math.min(90, this.pitch - (e.clientY - lastY) * 0.5));
            lastX = e.clientX;
            lastY = e.clientY;
            drawFallback();
            this.onAngleChange(this.yaw, this.pitch, this.zoom);
        };

        // 全局鼠标释放
        const onFallbackMouseUp = () => {
            isDragging = false;
        };

        document.addEventListener("mousemove", onFallbackMouseMove);
        document.addEventListener("mouseup", onFallbackMouseUp);

        canvas.addEventListener("wheel", (e) => {
            e.stopPropagation();
            e.preventDefault();
            this.zoom = Math.max(0.1, Math.min(3.0, this.zoom + (e.deltaY > 0 ? 0.1 : -0.1)));
            drawFallback();
            this.onAngleChange(this.yaw, this.pitch, this.zoom);
        }, { passive: false });

        // 存储降级模式的 document 级清理函数
        this._fallbackCleanupFns = [
            () => document.removeEventListener("mousemove", onFallbackMouseMove),
            () => document.removeEventListener("mouseup", onFallbackMouseUp),
        ];

        this._fallbackDraw = drawFallback;
        drawFallback();
    }

    /**
     * 更新角度参数
     * @param {number} yaw - 水平环绕角度
     * @param {number} pitch - 垂直俯仰角度
     * @param {number} zoom - 景别缩放
     */
    setAngles(yaw, pitch, zoom) {
        this.yaw = yaw;
        this.pitch = pitch;
        this.zoom = zoom;
        if (THREE) {
            this._updateIndicatorPosition();
        }
        if (this._fallbackDraw) this._fallbackDraw();
    }

    /**
     * 处理容器大小变化
     */
    resize() {
        if (!this.renderer || !this.camera) return;
        const width = this.wrapper.clientWidth || 160;
        const height = this.wrapper.clientHeight || 180;
        this.renderer.setSize(width, height);
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
    }

    /**
     * 释放所有资源
     */
    dispose() {
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
            this.animationId = null;
        }

        // 执行 Three.js 路径的清理函数
        if (this._cleanupFns) {
            this._cleanupFns.forEach(fn => fn());
            this._cleanupFns = null;
        }

        // 执行降级 canvas 路径的清理函数
        if (this._fallbackCleanupFns) {
            this._fallbackCleanupFns.forEach(fn => fn());
            this._fallbackCleanupFns = null;
        }

        // 释放 Three.js 资源
        if (this.thumbnailTexture) {
            this.thumbnailTexture.dispose();
            this.thumbnailTexture = null;
        }
        if (this.thumbnailPlane) {
            if (this.thumbnailPlane.geometry) this.thumbnailPlane.geometry.dispose();
            if (this.thumbnailPlane.material) this.thumbnailPlane.material.dispose();
            this.thumbnailPlane = null;
        }

        if (this.scene) {
            this.scene.traverse((obj) => {
                if (obj.geometry) obj.geometry.dispose();
                if (obj.material) {
                    if (Array.isArray(obj.material)) {
                        obj.material.forEach(m => m.dispose());
                    } else {
                        obj.material.dispose();
                    }
                }
            });
        }

        if (this.renderer) {
            this.renderer.dispose();
            const canvas = this.renderer.domElement;
            if (canvas && canvas.parentNode) {
                canvas.parentNode.removeChild(canvas);
            }
        }

        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.sphere = null;
        this.indicator = null;
        this.latitudeLines = [];
        this.longitudeLines = [];
        this.initialized = false;
    }
}

// ==================== 注册 ComfyUI 扩展 ====================
app.registerExtension({
    name: "MultiAngleCamera.Widget",

    getCustomWidgets() {
        return {
            /**
             * 自定义 CAMERA_ORBIT widget
             * @param {LGraphNode} node - ComfyUI 节点实例
             * @param {string} inputName - 输入参数名称
             * @returns {{ widget: object }} 创建的 widget 对象
             */
            CAMERA_ORBIT(node, inputName) {
                // 注入全局样式
                injectGlobalStyles();

                // ---- 状态对象 ----
                const state = {
                    yaw: 0,
                    pitch: 0,
                    zoom: 1.0,
                    preset: "custom",
                    prompt_enabled: true,
                };

                // ---- 创建容器 ----
                const container = document.createElement("div");
                container.style.cssText = STYLES.container;

                // ---- 预设按钮行 ----
                const presetRow = document.createElement("div");
                presetRow.style.cssText = STYLES.presetRow;

                const presetButtons = {};

                Object.entries(PRESETS).forEach(([key, preset]) => {
                    const btn = document.createElement("button");
                    btn.textContent = preset.label;
                    btn.className = "multiangle-preset-btn";
                    btn.style.cssText = STYLES.presetButton;
                    if (key === state.preset) {
                        btn.style.cssText = STYLES.presetButton + STYLES.presetButtonActive;
                    }
                    btn.addEventListener("mousedown", (e) => e.stopPropagation());
                    btn.addEventListener("click", (e) => {
                        e.stopPropagation();
                        // 更新状态
                        state.yaw = preset.yaw;
                        state.pitch = preset.pitch;
                        state.zoom = preset.zoom;
                        state.preset = key;

                        // 更新按钮高亮
                        Object.values(presetButtons).forEach(b => {
                            b.style.cssText = STYLES.presetButton;
                        });
                        btn.style.cssText = STYLES.presetButton + STYLES.presetButtonActive;

                        // 同步 3D 球体和滑块
                        if (sphereRenderer) {
                            sphereRenderer.setAngles(state.yaw, state.pitch, state.zoom);
                        }
                        syncSliders();
                        updateWidgetValue();
                    });
                    presetButtons[key] = btn;
                    presetRow.appendChild(btn);
                });

                container.appendChild(presetRow);

                // ---- 主体区域（左右布局）----
                const mainArea = document.createElement("div");
                mainArea.style.cssText = STYLES.mainArea;

                // 左侧：3D 球体画布
                const canvasWrapper = document.createElement("div");
                canvasWrapper.style.cssText = STYLES.canvasWrapper;
                mainArea.appendChild(canvasWrapper);

                // 右侧：参数控制面板
                const controlPanel = document.createElement("div");
                controlPanel.style.cssText = STYLES.controlPanel;

                // -- 水平环绕滑块 --
                const yawGroup = _createSliderGroup("水平环绕", "°", -180, 180, state.yaw, (val) => {
                    state.yaw = val;
                    state.preset = "custom";
                    updatePresetHighlight();
                    if (sphereRenderer) sphereRenderer.setAngles(state.yaw, state.pitch, state.zoom);
                    updateWidgetValue();
                });
                controlPanel.appendChild(yawGroup.element);

                // -- 垂直俯仰滑块 --
                const pitchGroup = _createSliderGroup("垂直俯仰", "°", -90, 90, state.pitch, (val) => {
                    state.pitch = val;
                    state.preset = "custom";
                    updatePresetHighlight();
                    if (sphereRenderer) sphereRenderer.setAngles(state.yaw, state.pitch, state.zoom);
                    updateWidgetValue();
                });
                controlPanel.appendChild(pitchGroup.element);

                // -- 景别缩放滑块 --
                const zoomGroup = _createSliderGroup("景别缩放", "", 0.1, 3.0, state.zoom, (val) => {
                    state.zoom = val;
                    state.preset = "custom";
                    updatePresetHighlight();
                    if (sphereRenderer) sphereRenderer.setAngles(state.yaw, state.pitch, state.zoom);
                    // 更新景别标签
                    zoomGroup.valueLabel.textContent = `${val.toFixed(1)} ${getZoomLabel(val)}`;
                    updateWidgetValue();
                }, 0.1);
                zoomGroup.valueLabel.textContent = `${state.zoom.toFixed(1)} ${getZoomLabel(state.zoom)}`;
                controlPanel.appendChild(zoomGroup.element);

                // -- 提示词开关 --
                const toggleRow = document.createElement("div");
                toggleRow.style.cssText = STYLES.toggleRow;

                const toggleLabel = document.createElement("span");
                toggleLabel.textContent = "提示词";
                toggleRow.appendChild(toggleLabel);

                const toggleEl = document.createElement("div");
                toggleEl.style.cssText = STYLES.toggle + (state.prompt_enabled ? STYLES.toggleActive : "");

                const toggleKnob = document.createElement("div");
                toggleKnob.style.cssText = STYLES.toggleKnob + (state.prompt_enabled ? STYLES.toggleKnobActive : "");
                toggleEl.appendChild(toggleKnob);

                toggleEl.addEventListener("mousedown", (e) => e.stopPropagation());
                toggleEl.addEventListener("click", (e) => {
                    e.stopPropagation();
                    state.prompt_enabled = !state.prompt_enabled;
                    if (state.prompt_enabled) {
                        toggleEl.style.cssText = STYLES.toggle + STYLES.toggleActive;
                        toggleKnob.style.cssText = STYLES.toggleKnob + STYLES.toggleKnobActive;
                    } else {
                        toggleEl.style.cssText = STYLES.toggle;
                        toggleKnob.style.cssText = STYLES.toggleKnob;
                    }
                    updateWidgetValue();
                });
                toggleRow.appendChild(toggleEl);
                controlPanel.appendChild(toggleRow);

                mainArea.appendChild(controlPanel);
                container.appendChild(mainArea);

                // ---- 辅助函数 ----

                /**
                 * 创建滑块组
                 */
                function _createSliderGroup(label, unit, min, max, value, onChange, step = 1) {
                    const group = document.createElement("div");
                    group.style.cssText = STYLES.sliderGroup;

                    const labelRow = document.createElement("div");
                    labelRow.style.cssText = STYLES.sliderLabel;

                    const labelText = document.createElement("span");
                    labelText.textContent = label;

                    const valueLabel = document.createElement("span");
                    valueLabel.textContent = `${value}${unit ? " " + unit : ""}`;
                    valueLabel.style.cssText = "min-width:50px;text-align:right;";

                    labelRow.appendChild(labelText);
                    labelRow.appendChild(valueLabel);

                    const slider = document.createElement("input");
                    slider.type = "range";
                    slider.min = min;
                    slider.max = max;
                    slider.step = step;
                    slider.value = value;
                    slider.className = "multiangle-slider";
                    slider.style.cssText = STYLES.slider;

                    // 更新滑块填充进度
                    const updateFill = () => {
                        const pct = ((slider.value - min) / (max - min)) * 100;
                        slider.style.setProperty("--fill", pct + "%");
                    };
                    updateFill();

                    slider.addEventListener("mousedown", (e) => e.stopPropagation());
                    slider.addEventListener("input", (e) => {
                        e.stopPropagation();
                        const val = parseFloat(slider.value);
                        if (unit === "°") {
                            valueLabel.textContent = `${Math.round(val)}${unit}`;
                        } else {
                            valueLabel.textContent = `${val.toFixed(1)} ${getZoomLabel(val)}`;
                        }
                        updateFill();
                        onChange(val);
                    });

                    group.appendChild(labelRow);
                    group.appendChild(slider);

                    return { element: group, slider, valueLabel, updateFill };
                }

                /**
                 * 同步所有滑块到当前状态
                 */
                function syncSliders() {
                    yawGroup.slider.value = state.yaw;
                    yawGroup.valueLabel.textContent = `${Math.round(state.yaw)}°`;
                    yawGroup.updateFill();

                    pitchGroup.slider.value = state.pitch;
                    pitchGroup.valueLabel.textContent = `${Math.round(state.pitch)}°`;
                    pitchGroup.updateFill();

                    zoomGroup.slider.value = state.zoom;
                    zoomGroup.valueLabel.textContent = `${state.zoom.toFixed(1)} ${getZoomLabel(state.zoom)}`;
                    zoomGroup.updateFill();
                }

                /**
                 * 更新预设按钮高亮状态
                 */
                function updatePresetHighlight() {
                    Object.entries(presetButtons).forEach(([key, btn]) => {
                        if (key === state.preset) {
                            btn.style.cssText = STYLES.presetButton + STYLES.presetButtonActive;
                        } else {
                            btn.style.cssText = STYLES.presetButton;
                        }
                    });
                }

                /**
                 * 更新 widget 的值（序列化为 JSON 字符串）
                 */
                function updateWidgetValue() {
                    widget.value = JSON.stringify({
                        yaw: state.yaw,
                        pitch: state.pitch,
                        zoom: state.zoom,
                        preset: state.preset,
                        prompt_enabled: state.prompt_enabled,
                    });
                }

                /**
                 * 从状态恢复 UI
                 */
                function restoreFromState() {
                    if (sphereRenderer) {
                        sphereRenderer.setAngles(state.yaw, state.pitch, state.zoom);
                    }
                    syncSliders();
                    updatePresetHighlight();
                    if (state.prompt_enabled) {
                        toggleEl.style.cssText = STYLES.toggle + STYLES.toggleActive;
                        toggleKnob.style.cssText = STYLES.toggleKnob + STYLES.toggleKnobActive;
                    } else {
                        toggleEl.style.cssText = STYLES.toggle;
                        toggleKnob.style.cssText = STYLES.toggleKnob;
                    }
                }

                // ---- 注册 DOM Widget ----
                const widget = node.addDOMWidget(inputName, "camera_orbit", container, {
                    serialize: true,
                    getValue() {
                        return JSON.stringify({
                            yaw: state.yaw,
                            pitch: state.pitch,
                            zoom: state.zoom,
                            preset: state.preset,
                            prompt_enabled: state.prompt_enabled,
                        });
                    },
                    setValue(v) {
                        try {
                            const data = typeof v === "string" ? JSON.parse(v) : v;
                            if (data && typeof data === "object") {
                                state.yaw = data.yaw ?? 0;
                                state.pitch = data.pitch ?? 0;
                                state.zoom = data.zoom ?? 1.0;
                                state.preset = data.preset ?? "custom";
                                state.prompt_enabled = data.prompt_enabled ?? true;
                                restoreFromState();
                            }
                        } catch (e) {
                            console.warn("[MultiAngleCamera] 反序列化失败:", e);
                        }
                    },
                    getMinHeight() { return 320; },
                    getMaxHeight() { return 400; },
                });

                // ---- 初始化 3D 球体渲染器 ----
                let sphereRenderer = null;

                const initSphere = async () => {
                    await loadThreeJS();
                    sphereRenderer = new CameraSphereRenderer(canvasWrapper, (yaw, pitch, zoom) => {
                        state.yaw = yaw;
                        state.pitch = pitch;
                        state.zoom = zoom;
                        state.preset = "custom";
                        syncSliders();
                        updatePresetHighlight();
                        updateWidgetValue();
                    });
                    await sphereRenderer.init();
                };

                initSphere();

                // ---- 监听输入图像变化，实时更新缩略图 ----
                let _thumbRetryTimer = null;
                let _thumbRetryCount = 0;
                const THUMB_MAX_RETRIES = 20;     // 最多重试 20 次（10 秒）
                const THUMB_RETRY_INTERVAL = 500; // 每次重试间隔 500ms

                /**
                 * 尝试加载缩略图（带重试机制，确保 Three.js 和图像就绪）
                 */
                const _tryLoadThumbnail = () => {
                    // 如果球体还没初始化，稍后重试
                    if (!sphereRenderer) {
                        _scheduleThumbRetry();
                        return;
                    }

                    // 查找 image 输入的连接
                    const imgInputIdx = node.inputs ? node.inputs.findIndex(inp => inp.name === "image") : -1;
                    if (imgInputIdx < 0) {
                        if (sphereRenderer) sphereRenderer.setThumbnail(null);
                        return;
                    }

                    const imgInput = node.inputs[imgInputIdx];
                    if (!imgInput || imgInput.link == null) {
                        // 没有连接，清除缩略图
                        if (sphereRenderer) sphereRenderer.setThumbnail(null);
                        return;
                    }

                    // 通过 link 找到上游节点
                    const link = node.graph.links[imgInput.link];
                    if (!link) {
                        _scheduleThumbRetry();
                        return;
                    }

                    const sourceNode = node.graph.getNodeById(link.origin_id);
                    if (!sourceNode) {
                        _scheduleThumbRetry();
                        return;
                    }

                    // 检查上游节点是否有图片输出
                    if (!sourceNode.imgs || sourceNode.imgs.length === 0) {
                        // 上游节点还没执行完，等待重试
                        _scheduleThumbRetry();
                        return;
                    }

                    // 取第一张图
                    const img = sourceNode.imgs[0];
                    if (img instanceof HTMLImageElement && img.naturalWidth > 0) {
                        // 图片已就绪，加载成功
                        _thumbRetryCount = 0;
                        if (sphereRenderer) sphereRenderer.setThumbnail(img);
                    } else if (img && img.tagName === 'IMG' && !img.complete) {
                        // 图片正在加载中，等 loaded 事件
                        img.addEventListener('load', () => {
                            _thumbRetryCount = 0;
                            if (sphereRenderer) sphereRenderer.setThumbnail(img);
                        }, { once: true });
                    } else {
                        // 图片未就绪，等待重试
                        _scheduleThumbRetry();
                    }
                };

                /**
                 * 安排缩略图重试（指数退避 + 上限）
                 */
                function _scheduleThumbRetry() {
                    if (_thumbRetryTimer) clearTimeout(_thumbRetryTimer);
                    _thumbRetryCount++;
                    if (_thumbRetryCount > THUMB_MAX_RETRIES) {
                        // 超过重试上限，不再重试
                        _thumbRetryCount = 0;
                        return;
                    }
                    _thumbRetryTimer = setTimeout(() => {
                        _tryLoadThumbnail();
                    }, THUMB_RETRY_INTERVAL);
                }

                // ===== 事件监听 =====

                // 1. 监听任意节点执行完成（上游可能刚产出图片）
                const _onExecuted = ({ nodeId }) => {
                    const imgInputIdx = node.inputs ? node.inputs.findIndex(inp => inp.name === "image") : -1;
                    if (imgInputIdx < 0) return;
                    const imgInput = node.inputs[imgInputIdx];
                    if (!imgInput || imgInput.link == null) return;
                    const link = node.graph.links[imgInput.link];
                    if (!link) return;
                    if (String(link.origin_id) === String(nodeId)) {
                        // 上游节点刚执行完，立即尝试加载
                        setTimeout(_tryLoadThumbnail, 80);
                    }
                };

                // 2. 监听工作流加载完成（从文件打开已有工作流）
                const _onGraphConfigured = () => {
                    // 工作流加载后节点结构就绪，重新加载缩略图
                    _thumbRetryCount = 0;
                    setTimeout(_tryLoadThumbnail, 200);
                };

                // 3. 监听连接变化（用户重新连线）
                const _onConnectionsChange = () => {
                    _thumbRetryCount = 0;
                    setTimeout(_tryLoadThumbnail, 80);
                };

                // 绑定事件
                app.api.addEventListener("executed", _onExecuted);
                app.api.addEventListener("graphChanged", _onGraphConfigured);

                // 覆盖 onConnectionsChange（ComfyUI 内部回调）
                const origOnConnectionsChange = node.onConnectionsChange;
                node.onConnectionsChange = function (side, slotIndex, connected, linkInfo, ioSlot) {
                    if (origOnConnectionsChange) {
                        origOnConnectionsChange.apply(this, arguments);
                    }
                    _onConnectionsChange();
                };

                // 初始加载（从现在开始尝试，带自动重试）
                _tryLoadThumbnail();

                // ---- 监听节点销毁 ----
                const origOnRemoved = node.onRemoved;
                node.onRemoved = function () {
                    if (sphereRenderer) {
                        sphereRenderer.dispose();
                        sphereRenderer = null;
                    }
                    // 清理缩略图重试定时器
                    if (_thumbRetryTimer) {
                        clearTimeout(_thumbRetryTimer);
                        _thumbRetryTimer = null;
                    }
                    // 清理事件监听
                    app.api.removeEventListener("executed", _onExecuted);
                    app.api.removeEventListener("graphChanged", _onGraphConfigured);
                    if (origOnRemoved) {
                        origOnRemoved.apply(this, arguments);
                    }
                };

                return { widget };
            },
        };
    },

    /**
     * 注册自定义节点定义（前端部分）
     */
    async registerCustomNodes() {
        // 前端节点注册由 Python 端完成，这里不需要额外操作
    },

    /**
     * 扩展初始化
     */
    async setup() {
        // 预加载 Three.js
        loadThreeJS();
    },
});
