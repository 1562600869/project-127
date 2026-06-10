# ccrl11734902 - claude (claude-opus-4-6-20260205)

写一个Node.js脚本，读取安卓adb devices输出的设备列表，对每台设备执行`dumpsys battery`解析电量百分比和充电状态，输出多设备电量看板。需处理设备离线、adb未安装、无设备连接等异常。先想清楚adb输出格式再动手。

## Requirements
- Language: JavaScript
- Type: undefined
- Model: claude
- 工作目录: project-127/claude/
- 必须在 project-127/claude/src/ 目录下创建所有代码文件
- 不要修改其他目录的文件
- Make sure the code is runnable