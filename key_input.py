from pynput import keyboard

pressed = False

def on_press(key):
    global pressed
    if key == keyboard.Key.space:
        pressed = True

def on_release(key):
    global pressed
    if key == keyboard.Key.space:
        pressed = False

listener = keyboard.Listener(on_press=on_press, on_release=on_release)
listener.start()
