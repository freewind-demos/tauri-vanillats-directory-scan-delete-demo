/** 补充 Window 上的目录选择器；与 lib.dom 并存。手机端需较新 Chrome + readwrite 才能删文件。 */
interface Window {
  showDirectoryPicker?: (options?: DirectoryPickerOptions) => Promise<FileSystemDirectoryHandle>
}
