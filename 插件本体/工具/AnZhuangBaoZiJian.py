"""安装包自检。用 Python 标准库检查 ZIP 完整性、版本和个人数据目录，不解压、不打印文件内容。"""
import json
import sys
import zipfile
from pathlib import PurePosixPath

前缀 = 'wo-de-jiuguan/'
样式 = '插件功能区/故事区/物品/框架面板/面板数据样式/'
静态配置 = {'manifest.json', 样式 + '签页分类.json', 样式 + '面板样式.json'}
运行目录 = set('万界仓库 数据信息 存档 储存的属性 储存的类别 预设指令 世界简介 意见本 自定义世界书 .workbuddy .git 测试用酒馆'.split())
说明目录 = set('储存的语言API 储存的绘图API ChuCunDeAPI 储存的配置 储存的会话 储存的任务'.split())
空占位 = {'插件功能区/故事区/世界书/自定义世界书/占位符', '测试用酒馆/占位符'}


def 检查(文件):
    with zipfile.ZipFile(文件) as 包:
        损坏 = 包.testzip()
        if 损坏:
            raise ValueError('CRC 校验失败 ' + 损坏)
        清单 = set()
        for 项 in 包.infolist():
            名 = 项.filename
            if not 名.startswith(前缀) or '\\' in 名 or ':' in 名 or '..' in 名.split('/') or '//' in 名:
                raise ValueError('异常路径 ' + 名)
            if 项.is_dir():
                continue
            路径 = 名[len(前缀):]
            if 路径 in 清单:
                raise ValueError('重复文件 ' + 路径)
            清单.add(路径)
            文件名 = PurePosixPath(路径)
            目录 = set(文件名.parts[:-1])
            if 路径 in 空占位 and not 包.read(项).strip():
                continue
            if 目录 & 运行目录:
                raise ValueError('发现运行数据 ' + 路径)
            if 目录 & 说明目录:
                if 文件名.name == '说明.txt':
                    continue
                if 文件名.name in {'占位符', '这里存放储存的API'} and not 包.read(项).strip():
                    continue
                raise ValueError('发现本地配置或记录 ' + 路径)
            if 文件名.suffix.lower() in {'.json', '.jsonl', '.log', '.env', '.ini', '.yaml', '.yml'} or 文件名.name.startswith('.env'):
                if 路径 not in 静态配置:
                    raise ValueError('未登记的数据文件 ' + 路径)
        必需 = 静态配置 | {'插件本体/ZhuRuKou.js', '服务端插件/wo-de-jiuguan/index.mjs',
                        '服务端插件/wo-de-jiuguan/CunDangLianDong.mjs'}
        if 必需 - 清单:
            raise ValueError('缺少文件 ' + ', '.join(sorted(必需 - 清单)))
        版本 = json.loads(包.read(前缀 + 'manifest.json'))['version']
        print(f'安装包 v{版本} 校验通过，共 {len(清单)} 个文件')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit('用法：python 插件本体/工具/AnZhuangBaoZiJian.py 安装包.zip')
    检查(sys.argv[1])
