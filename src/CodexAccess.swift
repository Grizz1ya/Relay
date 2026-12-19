// The classifier has no tools or project. All actual agent runs use the
// same CLI policy, independent of the kind of assignment or chat history.
enum CodexAccess:String {
    case read, full

    var sandbox:String { self == .full ? "danger-full-access" : "read-only" }
    var instruction:String {
        "Полный доступ. Выполняй запрошенные действия в пределах задачи пользователя. Проверь результат."
    }
}
