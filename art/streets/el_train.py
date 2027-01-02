"""The El's carriage, on its own so it can move: src/strip/elTrain.ts makes two trains of three out of it.

Writes public/assets/trains/el-car.glb. Needs gltfpack on the PATH:  python3 art/streets/el_train.py
"""

from elevated import car
from mesh import Block

if __name__ == "__main__":
    m = Block("el-car", 0, 0)
    car(m)
    m.save("trains")
