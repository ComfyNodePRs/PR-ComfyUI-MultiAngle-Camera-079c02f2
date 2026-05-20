"""
ComfyUI 多角度相机控制器 - Python 节点定义
提供相机角度参数解析和提示词生成功能
"""

import json


class MultiAngleCameraNode:
    """多角度相机控制器节点

    接收前端 3D 球体控制器传来的相机参数，
    解析后生成对应的角度描述提示词，
    同时输出原始数值参数供下游节点使用。
    """

    @classmethod
    def INPUT_TYPES(cls):
        """定义节点的输入类型"""
        return {
            "required": {
                "camera_control": ("CAMERA_ORBIT", {}),
            },
            "optional": {
                "image": ("IMAGE",),
            }
        }

    RETURN_TYPES = ("STRING", "FLOAT", "FLOAT", "FLOAT")
    RETURN_NAMES = ("angle_prompt", "yaw", "pitch", "zoom")
    FUNCTION = "process"
    CATEGORY = "image/camera"
    DESCRIPTION = "多角度相机控制器：通过 3D 球体交互设置相机角度，生成角度描述提示词"

    def process(self, camera_control, image=None):
        """处理相机控制参数，生成角度提示词

        Args:
            camera_control: JSON 字符串，包含 yaw, pitch, zoom, preset, prompt_enabled
            image: 可选的输入图像（预留接口）

        Returns:
            tuple: (angle_prompt, yaw, pitch, zoom)
        """
        # 解析相机控制参数
        try:
            if isinstance(camera_control, dict):
                data = camera_control
            else:
                data = json.loads(camera_control)
        except (json.JSONDecodeError, TypeError):
            data = {}

        yaw = max(-180.0, min(180.0, float(data.get("yaw", 0.0))))
        pitch = max(-90.0, min(90.0, float(data.get("pitch", 0.0))))
        zoom = max(0.1, min(3.0, float(data.get("zoom", 1.0))))
        preset = data.get("preset", "custom")
        prompt_enabled = data.get("prompt_enabled", True)

        # 生成角度描述提示词
        angle_prompt = self._generate_prompt(yaw, pitch, zoom, preset, prompt_enabled)

        return (angle_prompt, yaw, pitch, zoom)

    def _generate_prompt(self, yaw, pitch, zoom, preset="custom", prompt_enabled=True):
        """根据角度参数生成自然语言描述提示词

        Args:
            yaw: 水平环绕角度 (-180 ~ 180)
            pitch: 垂直俯仰角度 (-90 ~ 90)
            zoom: 景别缩放值
            preset: 预设名称
            prompt_enabled: 是否启用提示词生成

        Returns:
            str: 角度描述提示词，包含数值角度和自然语言描述
        """
        # 如果提示词开关关闭，返回空字符串
        if not prompt_enabled:
            return ""

        # 根据 yaw 判断水平方向
        horizontal_desc = self._get_horizontal_description(yaw)

        # 根据 pitch 判断垂直方向
        vertical_desc = self._get_vertical_description(pitch)

        # 根据 zoom 判断景别
        shot_desc = self._get_shot_description(zoom)

        # 组合自然语言描述
        desc_parts = [horizontal_desc]
        if vertical_desc:
            desc_parts.append(vertical_desc)
        desc_parts.append(shot_desc)
        natural_desc = ", ".join(desc_parts)

        # 构建包含精确角度数值的结构化提示词
        # 格式：摄像机角度: yaw=0°, pitch=0°, zoom=1.0 (front view, medium shot)
        prompt_parts = []

        # 精确角度数值（模型可以直接理解的关键参数）
        prompt_parts.append(f"camera angle: yaw={yaw:.0f}°, pitch={pitch:.0f}°, zoom={zoom:.1f}")

        # 自然语言描述（帮助模型理解场景意图）
        prompt_parts.append(f"({natural_desc})")

        # 如果是预设模式，标注预设名称
        if preset and preset != "custom":
            preset_label = self._get_preset_label(preset)
            prompt_parts.append(f"[preset: {preset_label}]")

        return " ".join(prompt_parts)

    def _get_preset_label(self, preset):
        """获取预设名称的中文标签

        Args:
            preset: 预设键名

        Returns:
            str: 预设中文标签
        """
        preset_labels = {
            "fisheye": "鱼眼视角",
            "tilted": "倾斜视角",
            "front_top": "正面俯拍",
            "front_bottom": "正面仰拍",
            "panorama_top": "全景俯拍",
            "back": "背面视角",
        }
        return preset_labels.get(preset, preset)

    def _get_horizontal_description(self, yaw):
        """根据 yaw 角度获取水平方向描述

        Args:
            yaw: 水平环绕角度 (-180 ~ 180)

        Returns:
            str: 水平方向描述
        """
        # 归一化角度到 -180 ~ 180 范围
        while yaw > 180:
            yaw -= 360
        while yaw < -180:
            yaw += 360

        # 判断方向区间
        if -22.5 <= yaw < 22.5:
            return "front view"
        elif 22.5 <= yaw < 67.5:
            return "front-left diagonal view"
        elif 67.5 <= yaw < 112.5:
            return "left side profile view"
        elif 112.5 <= yaw < 157.5:
            return "back-left diagonal view"
        elif yaw >= 157.5 or yaw <= -157.5:
            return "back view"
        elif -157.5 <= yaw < -112.5:
            return "back-right diagonal view"
        elif -112.5 <= yaw < -67.5:
            return "right side profile view"
        elif -67.5 <= yaw < -22.5:
            return "front-right diagonal view"
        else:
            return "front view"

    def _get_vertical_description(self, pitch):
        """根据 pitch 角度获取垂直方向描述

        Args:
            pitch: 垂直俯仰角度 (-90 ~ 90)

        Returns:
            str: 垂直方向描述，中间角度返回空字符串
        """
        if pitch > 30:
            return "looking down from above"
        elif pitch < -30:
            return "looking up from below"
        else:
            return ""

    def _get_shot_description(self, zoom):
        """根据 zoom 值获取景别描述

        Args:
            zoom: 景别缩放值

        Returns:
            str: 景别描述
        """
        if zoom < 0.5:
            return "close-up shot"
        elif zoom > 2.0:
            return "wide shot"
        else:
            return "medium shot"


# 节点类映射：将节点类名映射到节点类
NODE_CLASS_MAPPINGS = {
    "MultiAngleCameraNode": MultiAngleCameraNode
}

# 节点显示名称映射：ComfyUI 界面中显示的友好名称
NODE_DISPLAY_NAME_MAPPINGS = {
    "MultiAngleCameraNode": "🎬 Multi-Angle Camera"
}
