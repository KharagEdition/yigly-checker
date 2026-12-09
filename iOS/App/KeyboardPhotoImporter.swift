import ImageIO
import UIKit
import YiglyCore

/// Prepares the "Use my photo" copy (`KeyboardPhoto`): the picked photo is decoded at most 2,400 px
/// on its longer edge and turned upright (ImageIO thumbnail), the middle cut to the keyboard's 3:2
/// shape, scaled to at most 1,200 px wide and saved again as a JPEG in the App Group. Drawing it again
/// drops the original's metadata (place, camera, time). Nothing is uploaded.
enum KeyboardPhotoImporter {
    private static let jpegQuality: CGFloat = 0.85

    /// The new copy's JPEG, or nil when `data` is not a picture. Runs off the main thread.
    static func prepare(_ data: Data) -> Data? {
        let sourceOptions = [kCGImageSourceShouldCache: false] as CFDictionary
        guard let source = CGImageSourceCreateWithData(data as CFData, sourceOptions),
              CGImageSourceGetCount(source) > 0 else { return nil }
        let thumbnailOptions = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,  // EXIF orientation applied
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: KeyboardPhoto.importMaxEdge,
        ] as CFDictionary
        guard let upright = CGImageSourceCreateThumbnailAtIndex(source, 0, thumbnailOptions) else { return nil }

        let crop = KeyboardPhoto.cropRect(width: upright.width, height: upright.height)
        guard crop.width > 0, crop.height > 0,
              let middle = upright.cropping(to: CGRect(x: crop.x, y: crop.y, width: crop.width, height: crop.height))
        else { return nil }

        let size = KeyboardPhoto.targetSize(width: middle.width, height: middle.height)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let renderer = UIGraphicsImageRenderer(size: CGSize(width: size.width, height: size.height), format: format)
        return renderer.jpegData(withCompressionQuality: jpegQuality) { _ in
            UIImage(cgImage: middle).draw(in: CGRect(x: 0, y: 0, width: size.width, height: size.height))
        }
    }

    /// Prepares and saves the copy. False when the photo can't be read or saved; the old copy is kept.
    static func importPhoto(_ data: Data) async -> Bool {
        await Task.detached(priority: .userInitiated) {
            guard let jpeg = prepare(data) else { return false }
            return KeyboardPhoto.save(jpeg)
        }.value
    }

    /// The saved copy, for the picker's preview.
    static func load() -> UIImage? {
        let url = KeyboardPhoto.fileURL()
        guard KeyboardPhoto.exists(at: url) else { return nil }
        return UIImage(contentsOfFile: url.path)
    }
}
