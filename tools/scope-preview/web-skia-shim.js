const types = require('../../node_modules/@shopify/react-native-skia/lib/commonjs/skia/types');
const { JsiSkApi } = require('../../node_modules/@shopify/react-native-skia/lib/commonjs/skia/web');
const Skia = JsiSkApi(globalThis.CanvasKit);
function createPicture(cb, rect) {
  const rec = Skia.PictureRecorder();
  const c = rec.beginRecording(rect || Skia.XYWHRect(-2000, -2000, 6000, 6000));
  cb(c);
  return rec.finishRecordingAsPicture();
}
module.exports = { ...types, Skia, createPicture, vec: (x = 0, y) => Skia.Point(x, y ?? x),
  Canvas: () => null, Picture: () => null, SkiaPictureView: () => null };
