enum CodexAccess:String {
    case read, project, full

    var sandbox:String {
        switch self {
        case .read: return "read-only"
        case .project: return "workspace-write"
        case .full: return "danger-full-access"
        }
    }

    var instruction:String {
        switch self {
        case .read: return "Режим чтения. Не меняй файлы."
        case .project: return "Правки разрешены в папках проекта. Проверь результат."
        case .full: return "Полный доступ. Выполняй только запрошенные действия в пределах задачи пользователя. Проверь результат."
        }
    }
}
