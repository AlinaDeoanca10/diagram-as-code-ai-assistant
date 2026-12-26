workspace "golang-gin-realworld-example-app" "Architecture extracted from static repository evidence." {
    model {
        e_system = softwareSystem "golang-gin-realworld-example-app" "Repository architecture. Observed source languages: Go." {
            e_element_1 = container "golang-gin-realworld-example-app" "Backend service. Framework entry point." "Gin" {
                e_element_2 = component "Data Models" "Responsibility grouped by the source layout." "Gin"
                e_element_3 = component "API" "This component implements API handling." "Gin"
                e_element_4 = component "Data Access" "This component provides persistence or repository access." "Gin"
                e_element_5 = component "Application Runtime" "Framework entry point." "Gin"
            }
        }
    }
    views {
        systemContext e_system "SystemContext" {
            include *
            autolayout lr
        }
        container e_system "Containers" {
            include *
            autolayout lr
        }
        component e_element_1 "Components_element_1" {
            include *
            autolayout lr
        }
    }
}
