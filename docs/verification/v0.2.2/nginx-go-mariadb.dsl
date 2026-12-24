workspace "NGINX Go MariaDB" "Architecture extracted from static repository evidence." {
    model {
        e_system = softwareSystem "NGINX Go MariaDB" "Repository architecture. Observed source languages: Go." {
            e_element_1 = container "backend" "Backend service. Service declared by Docker Compose." "Go net/http" {
                e_element_4 = component "API" "Framework or runtime responsibility declaration." "Go net/http"
                e_element_5 = component "Data Access" "Client call names a connection target. Data Access connects to db." "Go net/http"
            }
            e_element_2 = container "db" "Database. Service declared by Docker Compose." "MariaDB"
            e_element_3 = container "proxy" "Web server or gateway. Service declared by Docker Compose. proxy routes requests to backend." "NGINX"
        }
        e_element_1 -> e_element_2 "Depends on service (Compose depends_on)" "Startup order"
        e_element_3 -> e_element_1 "Depends on service (Compose depends_on)" "Startup order"
        e_element_3 -> e_element_1 "Routes requests" "HTTP"
        e_element_5 -> e_element_2 "Connects to database" "MySQL"
        deploymentEnvironment "Unspecified" {
            d_deployment_0 = deploymentNode "Docker Compose" "Compose services declaration." "Docker Compose" {
                d_deployment_1 = deploymentNode "backend" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_1
                }
                d_deployment_2 = deploymentNode "db" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_2
                }
                d_deployment_3 = deploymentNode "proxy" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_3
                }
                d_deployment_4 = deploymentNode "Volume: db-data" "Named persistent volume mounted by db." "Docker persistent volume" {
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
