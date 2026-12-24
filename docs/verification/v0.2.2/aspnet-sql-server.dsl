workspace "ASP.NET SQL Server" "Architecture extracted from static repository evidence." {
    model {
        e_system = softwareSystem "ASP.NET SQL Server" "Repository architecture. Observed source languages: C#, JavaScript." {
            e_element_1 = container "web" "Backend service. Service declared by Docker Compose." "ASP.NET Core" {
                e_element_3 = component "API" "Responsibility grouped by the source layout." "ASP.NET Core"
                e_element_4 = component "Data Models" "Responsibility grouped by the source layout." "ASP.NET Core"
                e_element_5 = component "Application Runtime" "Framework entry point." "ASP.NET Core"
            }
            e_element_2 = container "db" "Database. Service declared by Docker Compose." "SQL Server"
        }
        e_element_3 -> e_element_4 "Imports application code" "Source import"
        deploymentEnvironment "Unspecified" {
            d_deployment_0 = deploymentNode "Docker Compose" "Compose services declaration." "Docker Compose" {
                d_deployment_1 = deploymentNode "web" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_1
                }
                d_deployment_2 = deploymentNode "db" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_2
                }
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
        deployment e_system "Unspecified" "Deployment" {
            include *
            autolayout lr
        }
    }
}
